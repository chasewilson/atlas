package main

import (
	_ "example.org/adapter/codec"
	. "example.org/app/nested/pkg"
	alias "example.org/library"
	"fmt"
)

func main() { fmt.Println(alias.Name, Message) }
