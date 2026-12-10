package cmd

import (
	"bytes"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestRootCommands(t *testing.T) {
	t.Parallel()
	names := map[string]bool{}
	for _, c := range rootCmd.Commands() {
		names[c.Name()] = true
	}
	for _, want := range []string{"doctor", "dirs", "projects", "logs", "session", "serve", "peer", "mobile", "remote"} {
		require.True(t, names[want], "missing %q command", want)
	}
	for _, gone := range []string{"login", "logout", "run", "models", "stats", "schema", "update-providers", "server"} {
		require.False(t, names[gone], "removed command %q is still registered", gone)
	}
}

func TestRootFlags(t *testing.T) {
	t.Parallel()
	for _, gone := range []string{"yolo", "session", "continue", "remote", "port", "lan"} {
		require.Nil(t, rootCmd.Flags().Lookup(gone), "dead TUI flag --%s is still registered on rootCmd", gone)
	}
	for _, name := range []string{"cwd", "data-dir", "debug"} {
		require.NotNil(t, rootCmd.PersistentFlags().Lookup(name), "missing --%s", name)
	}
}

func TestBareRootPrintsHelp(t *testing.T) {
	var out bytes.Buffer
	rootCmd.SetOut(&out)
	rootCmd.SetErr(&out)
	t.Cleanup(func() {
		rootCmd.SetOut(nil)
		rootCmd.SetErr(nil)
	})
	require.NoError(t, rootCmd.RunE(rootCmd, nil))
	text := out.String()
	require.Contains(t, text, "Usage:")
	require.Contains(t, text, "serve")
	require.Contains(t, text, "doctor")
	require.Contains(t, text, "session")
}
