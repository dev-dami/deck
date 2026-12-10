package version

import (
	"strconv"
	"testing"
)

func TestVersionInvariants(t *testing.T) {
	if Version == "" {
		t.Fatal("Version must not be empty")
	}
	if Version == "(devel)" {
		t.Fatalf("Version must not remain raw module pseudo-value %q", Version)
	}
	if Commit == "" {
		t.Fatal("Commit must not be empty")
	}
}

func TestBuildIDInvariants(t *testing.T) {
	if BuildID == "" {
		t.Fatal("BuildID must be populated by init()")
	}
	if BuildID == "unknown" {
		t.Fatal("BuildID must resolve for the running test executable")
	}

	derived := deriveBuildID()
	if derived != deriveBuildID() {
		t.Fatalf("deriveBuildID() not deterministic: %q != %q", derived, deriveBuildID())
	}
	if derived == "unknown" {
		t.Fatal("deriveBuildID() returned unknown for the running test executable")
	}
	n, err := strconv.ParseInt(derived, 36, 64)
	if err != nil || n <= 0 {
		t.Fatalf("deriveBuildID() = %q, want positive base-36 timestamp (err=%v, n=%d)", derived, err, n)
	}
	if Commit == "unknown" && BuildID != derived {
		t.Fatalf("development BuildID = %q, want derived %q", BuildID, derived)
	}
}
