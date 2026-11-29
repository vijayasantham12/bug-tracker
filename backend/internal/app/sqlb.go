package app

import (
	"strconv"
	"strings"
)

// sqlb builds a SQL string with positional ($n) arguments.
type sqlb struct {
	args []any
}

// arg adds a value and returns its placeholder.
func (b *sqlb) arg(v any) string {
	b.args = append(b.args, v)
	return "$" + strconv.Itoa(len(b.args))
}

func and(parts []string) string {
	if len(parts) == 0 {
		return "true"
	}
	return strings.Join(parts, " and ")
}
