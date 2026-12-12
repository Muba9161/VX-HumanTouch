# Shared Knowledge Hub folder

Anything you put in this folder is sent to the VorldX Knowledge Hub at
`projects/<this project>/` as a pull request. Nothing outside this folder ever
leaves the project. Changes made in the hub come back here as a pull request.

| Folder   | What goes in it                         |
| -------- | --------------------------------------- |
| `Docs/`  | Architecture, how-tos, decisions        |
| `Decks/` | Presentations and PDFs                  |
| `Media/` | Videos, screenshots, design files       |
| `SOPs/`  | Step-by-step procedures                 |

Name files `YYYY-MM-DD_HH-MM_Title.ext`, for example
`2026-12-11_17-00_Product-Demo.mp4`. Hyphens, no spaces. Large files go through
Git LFS automatically.

Push as usual and the sync runs by itself, or run `vorldx sync` to send the
folder now (it also works when the project is not in Git).
