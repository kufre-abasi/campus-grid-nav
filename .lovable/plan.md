# Fix grid extension duplicate codes

## Changes
- Update extension planning to keep a complete mapping of every existing cell to its final cell, not only renamed cells.
- Before assigning final geocodes, move every retained cell to a unique temporary code; remove out-of-area cells first.
- Assign all final row, column, coordinate, and geocode values, then insert genuinely new cells.
- Save the campus dimensions only after the grid update succeeds, so a failed attempt cannot leave mismatched campus settings.
- Keep the operation retry-safe so grids left with temporary codes by an earlier failed attempt recover on the next extension.

## Verification
- Check the project build signal.
- Exercise an extension in the preview and confirm the grid saves without a duplicate-key error.
