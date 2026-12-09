package cmd

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"strings"

	"github.com/charmbracelet/x/ansi"
	"github.com/charmbracelet/x/term"
	"github.com/spf13/cobra"

	"github.com/dev-dami/deck/internal/app"
	"github.com/dev-dami/deck/internal/config"
	"github.com/dev-dami/deck/internal/db"
	"github.com/dev-dami/deck/internal/deck/doctor"
	"github.com/dev-dami/deck/internal/deck/engine"
	decklog "github.com/dev-dami/deck/internal/log"
	"github.com/dev-dami/deck/internal/projects"
	"github.com/dev-dami/deck/internal/skills"
	"github.com/dev-dami/deck/internal/version"
	"github.com/dev-dami/deck/internal/workspace"
)

func init() {
	rootCmd.PersistentFlags().StringP("cwd", "c", "", "Current working directory")
	rootCmd.PersistentFlags().StringP("data-dir", "D", "", "Custom deck data directory")
	rootCmd.PersistentFlags().BoolP("debug", "d", false, "Debug")
	rootCmd.Flags().BoolP("help", "h", false, "Help")
	rootCmd.Flags().BoolP("yolo", "y", false, "Approve everything the agents ask without asking you")
	rootCmd.Flags().StringP("session", "s", "", "Continue a previous session by ID")
	rootCmd.Flags().BoolP("continue", "C", false, "Continue the most recent session")
	rootCmd.MarkFlagsMutuallyExclusive("session", "continue")

	rootCmd.AddCommand(
		doctorCmd,
		dirsCmd,
		projectsCmd,
		logsCmd,
		sessionCmd,
		peerCmd,
	)
}

var rootCmd = &cobra.Command{
	Use:     "deck",
	Short:   "one deck for all your agents",
	Long:    "Deck runs your own claude, codex, opencode and agy CLIs side by side in one shared chat.\n\nThis binary is the headless Deck engine used by the Desktop app ('deck serve --rpc'), phone/web remote ('deck serve', 'deck remote', 'deck mobile'), and CLI subcommands.",
	Version: version.Version,
	Example: `
# Serve this project to the Deck desktop app (gRPC)
deck serve --rpc

# Run Deck headless for teammates and/or phone remote
deck serve --remote --lan

# Serve Deck to your phone on the local network
deck remote --lan

# Check which agent CLIs Deck can drive
deck doctor

# List and inspect sessions
deck session list
  `,
	RunE: func(cmd *cobra.Command, _ []string) error {
		return cmd.Help()
	},
}

var doctorCmd = &cobra.Command{
	Use:   "doctor",
	Short: "Check the agent CLIs Deck can drive",
	RunE: func(cmd *cobra.Command, _ []string) error {
		return doctor.Run(cmd.Context(), os.Stdout)
	},
}

// Execute runs the deck command. The caller exits non-zero on an error
// (cobra has already printed it), after stopping any profiles.
func Execute() error {
	// config.Load logs while it resolves; the log file only exists once the
	// data directory is known, so early logs are dropped.
	slog.SetDefault(slog.New(slog.DiscardHandler))
	return rootCmd.ExecuteContext(context.Background())
}

// supportsProgressBar tries to determine whether the current terminal supports
// progress bars by looking into environment variables.
func supportsProgressBar() bool {
	if !term.IsTerminal(os.Stderr.Fd()) {
		return false
	}
	termProg := strings.ToLower(os.Getenv("TERM_PROGRAM"))
	_, isWindowsTerminal := os.LookupEnv("WT_SESSION")

	return isWindowsTerminal ||
		strings.Contains(termProg, "ghostty") ||
		strings.Contains(termProg, "iterm2") ||
		strings.Contains(termProg, "rio")
}

// setupWorkspaceWithProgressBar wraps setupWorkspace with an optional
// terminal progress bar shown during initialization.
func setupWorkspaceWithProgressBar(cmd *cobra.Command) (workspace.Workspace, func(), error) {
	showProgress := supportsProgressBar()
	if showProgress {
		_, _ = fmt.Fprintf(os.Stderr, ansi.SetIndeterminateProgressBar)
	}

	ws, cleanup, err := setupWorkspace(cmd)

	if showProgress {
		_, _ = fmt.Fprintf(os.Stderr, ansi.ResetProgressBar)
	}

	return ws, cleanup, err
}

// setupWorkspace returns the workspace and its cleanup.
func setupWorkspace(cmd *cobra.Command) (workspace.Workspace, func(), error) {
	return setupLocalWorkspace(cmd)
}

// setupLocalWorkspace creates the in-process app (sessions, messages, files)
// and Deck's engine, and joins them in a DeckWorkspace.
func setupLocalWorkspace(cmd *cobra.Command) (workspace.Workspace, func(), error) {
	debug, _ := cmd.Flags().GetBool("debug")
	yolo, _ := cmd.Flags().GetBool("yolo")
	dataDir, _ := cmd.Flags().GetString("data-dir")
	ctx := cmd.Context()

	cwd, err := ResolveCwd(cmd)
	if err != nil {
		return nil, nil, err
	}

	store, err := config.Init(cwd, dataDir, debug)
	if err != nil {
		return nil, nil, err
	}

	cfg := store.Config()
	store.Overrides().SkipPermissionRequests = yolo

	if err := os.MkdirAll(cfg.Options.DataDirectory, 0o700); err != nil {
		return nil, nil, fmt.Errorf("failed to create data directory: %q %w", cfg.Options.DataDirectory, err)
	}

	gitIgnorePath := filepath.Join(cfg.Options.DataDirectory, ".gitignore")
	if _, err := os.Stat(gitIgnorePath); os.IsNotExist(err) {
		if err := os.WriteFile(gitIgnorePath, []byte("*\n"), 0o644); err != nil {
			return nil, nil, fmt.Errorf("failed to create .gitignore file: %q %w", gitIgnorePath, err)
		}
	}

	if err := projects.Register(cwd, cfg.Options.DataDirectory); err != nil {
		slog.Warn("Failed to register project", "error", err)
	}

	// Set the log file up first: the work below runs side by side, and all
	// of it should log to the file rather than the discard handler Execute
	// starts with.
	logFile := filepath.Join(cfg.Options.DataDirectory, "logs", "deck.log")
	decklog.Setup(logFile, debug)

	// Deck's engine drives the user's own agent CLIs in place of Deck's
	// agent. No telemetry is sent. It shares nothing with the app below
	// (its own config, thread store, broker and PATH lookups), so it starts
	// while the database is opened and skills are discovered.
	type engineResult struct {
		eng *engine.Engine
		err error
	}
	engineCh := make(chan engineResult, 1)
	go func() {
		eng, err := engine.Start()
		engineCh <- engineResult{eng, err}
	}()
	closeEngine := func() {
		if r := <-engineCh; r.eng != nil {
			r.eng.Close()
		}
	}

	// Discover skills once before app.New, while the database opens (and
	// migrates). Local mode hosts a single workspace per process, so
	// WithGlobalMirror keeps the package globals (which the TUI reads via
	// skills.GetLatestStates) in sync with the manager.
	discoveryCfg := localSkillsDiscoveryConfig(store)
	type skillsResult struct {
		all, active []*skills.Skill
		states      []*skills.SkillState
	}
	skillsCh := make(chan skillsResult, 1)
	go func() {
		all, active, states := skills.DiscoverFromConfig(discoveryCfg)
		skillsCh <- skillsResult{all, active, states}
	}()

	conn, err := db.Connect(ctx, cfg.Options.DataDirectory)
	if err != nil {
		<-skillsCh
		closeEngine()
		return nil, nil, err
	}

	found := <-skillsCh
	skillsMgr := skills.NewManager(
		found.all, found.active, found.states,
		skills.WithGlobalMirror(),
		skills.WithResolvedPaths(discoveryCfg.ResolvePaths()),
		skills.WithWorkingDir(discoveryCfg.WorkingDir),
	)

	appInstance, err := app.New(ctx, conn, store, skillsMgr)
	if err != nil {
		_ = conn.Close()
		slog.Error("Failed to create app instance", "error", err)
		closeEngine()
		return nil, nil, err
	}

	r := <-engineCh
	if r.err != nil {
		appInstance.Shutdown()
		return nil, nil, r.err
	}
	eng := r.eng
	ws := workspace.NewDeckWorkspace(appInstance, store, eng)
	cleanup := func() {
		eng.Close()
		ws.Shutdown() // stores queued tool results, then shuts the app down
	}
	return ws, cleanup, nil
}

// localSkillsDiscoveryConfig adapts a *config.ConfigStore to the inputs
// skills.DiscoverFromConfig expects.
func localSkillsDiscoveryConfig(store *config.ConfigStore) skills.DiscoveryConfig {
	opts := store.Config().Options
	var paths, disabled []string
	if opts != nil {
		paths = opts.SkillsPaths
		disabled = opts.DisabledSkills
	}
	var resolver func(string) (string, error)
	if r := store.Resolver(); r != nil {
		resolver = r.ResolveValue
	}
	return skills.DiscoveryConfig{
		SkillsPaths:    paths,
		DisabledSkills: disabled,
		WorkingDir:     store.WorkingDir(),
		Resolver:       resolver,
	}
}

func ResolveCwd(cmd *cobra.Command) (string, error) {
	cwd, _ := cmd.Flags().GetString("cwd")
	if cwd != "" {
		err := os.Chdir(cwd)
		if err != nil {
			return "", fmt.Errorf("failed to change directory: %v", err)
		}
		return cwd, nil
	}
	cwd, err := os.Getwd()
	if err != nil {
		return "", fmt.Errorf("failed to get current working directory: %v", err)
	}
	return cwd, nil
}
