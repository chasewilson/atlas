module example.org/app

go 1.22

require example.org/adapter v1.2.0

// The workspace overrides this replacement.
replace example.org/adapter => ../older-adapter
