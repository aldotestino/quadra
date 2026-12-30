---
"quadra": patch
---

The `quadra` command no longer reads a `.env` or a `bunfig.toml` from the folder where it is started. It took its settings from them, and a `bunfig.toml` could name a script for it to run. An AI assistant starts the command in the folder of the project that is open, so update before opening one that you don't trust.
