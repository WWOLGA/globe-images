# Globe images

Pictures of the Earth for the Photo Globe widget in Claude.

Each file is one view of the globe, 896 x 448 pixels: the day side on the left half (NASA Blue Marble),
the night side on the right half (NASA Black Marble city lights). The widget picks the view nearest to you
and cuts the night half along the real line between day and night as it moves.

File names: `g{tilt}_{longitude}.jpg`
- tilt: the latitude at the middle of the view, every 15 degrees from -60 to 60
- longitude: the longitude at the middle of the view, every 10 degrees from -180 to 170

The files must stay in the top folder of the `main` branch, with these names, and the repository must stay public.

Imagery: NASA Visible Earth (Blue Marble, Black Marble / Earth at Night), public domain.
