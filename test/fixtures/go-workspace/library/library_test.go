package library_test

import (
	lib "example.org/library"
	"testing"
)

func TestName(t *testing.T) {
	if lib.Name == "" {
		t.Fatal("missing name")
	}
}
