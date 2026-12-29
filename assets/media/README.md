# Media Slots (`assets/media/`)

Drop real images here and `scripts/generate.mjs` will automatically embed them into your dark and light SVGs (including on daily GitHub Actions refreshes):

- `avatar.jpg` (or `.png` / `.webp`) -> Centered hero portrait (Hero A)
- `artview.png` (or `.jpg` / `.webp`) -> Right-side thumbnail in the ArtView card (Project A)
- `skorplus.png` (or `.jpg` / `.webp`) -> Right-side thumbnail in the Project SkorPlus card (Project A)
- `teev.png` (or `.jpg` / `.webp`) -> Right-side thumbnail in the Tee-V card (Project A)
- `clipture.png` (or `.jpg` / `.webp`) -> Right-side thumbnail in the Clipture card (Project A)

If a project image is missing, that card cleanly keeps the full-width text layout until you add the file.
Keep screenshots compact (around `480px` wide) so generated SVGs stay fast to load.
