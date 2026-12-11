package main

import lib "example.org/library"

var _ = lib.Name
var _ = `
import "example.org/in-a-string"
`

/* import "example.org/in-a-comment" */
