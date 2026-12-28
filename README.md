# Cube Studio

[Play in your browser](https://joyboyrobot7.github.io/Cube-Studio/) · [Download the source](https://github.com/Joyboyrobot7/Cube-Studio/archive/refs/heads/main.zip) · [Run the tests](#run-the-tests)

This is my second GitHub project, after [Linkflow](https://github.com/Joyboyrobot7/Linkflow). I wanted to see how a 6×6×6 cube works behind the scenes. If I turn just one of the middle layers, which pieces move, and where do their colors end up?

Cube Studio lets you try it. Rotate the view, turn any of the 18 slices, or scramble the cube and time a solve. It runs in the browser using JavaScript, WebGL 2, HTML and CSS.

![Cube Studio showing a solved cube, the six layer depths and the turn controls](docs/cube-studio.png)

## Try one move

1. Start with the solved cube and choose **Layer 2**.
2. Press **F**. Watch the slice just behind the front face turn. The move counter should read **1**.
3. Click **Undo**. The cube should say **Solved** and show **0** moves.
4. Now try **Scramble cube**. The timer waits until you make your first turn.

## Run it locally

Download the ZIP above, extract it and open **index.html**. Keep **cube.js** and **styles.css** in the same folder. The puzzle works offline with a browser that supports WebGL 2. There is no build step.

## Controls

| Action | How |
| --- | --- |
| Look around | Choose **Orbit** and drag. You can also focus the cube and use the arrow keys. |
| Turn a slice | Choose **Turn slice** and drag across a tile. |
| Pick a precise turn | Choose a direction, a depth from 1 to 6, then a face. Depth 1 is closest to that face. |
| Turn by keyboard | **F** front, **R** right, **U** top, **B** back, **L** left, **D** bottom. Hold **Shift** to turn counterclockwise. |
| Zoom and recenter | Scroll, use **+** or **−**, or click the circular arrow beside the zoom buttons to restore the view. |
| Start over | **Undo** reverses your last move. **Reset** restores the solved cube and clears the timer and history. |
| Full screen | Use the icon in the upper-right corner of the viewer. **Esc** exits. |

The scramble makes 35 turns. Those turns stay out of your move count. The timer stops when each face has a single color. Refreshing the page starts a new puzzle.

## How it works

The puzzle model lives in [cube.js](cube.js). These are the functions I would start with when reading the code.

- **makePieces** creates 216 pieces. Only the outside faces get stickers, 36 per face.
- **turnPieces** selects 36 pieces at the chosen depth and rotates their positions and sticker directions by 90°. It rounds the result back onto the grid so errors don't build up over many turns.
- **pickTile** and **chooseDragAxis** work out which tile you touched and which direction the slice should turn.
- **renderContext** uses WebGL 2 to draw the pieces and stickers in two batches. The animation previews the turn before the model commits it.
- **isSolved** groups stickers by the direction they face. Rotating the whole cube still counts as solved.

[index.html](index.html) contains the controls and quick guide. [styles.css](styles.css) handles the layout, dark mode and reduced motion.

## Run the tests

With Node.js installed, open a terminal in the project folder and run

```sh
node --test tests/cube.test.cjs
```

The [five tests](tests/cube.test.cjs) use Node's built-in test runner. They check the starting layout, the path of a corner sticker, all 18 slices, whole-cube rotation and reversing a sequence of moves. No packages are required.

For a visual check, try the move above, then drag a tile in **Turn slice** mode and use **Undo**. If the 3D view is unavailable, check that your browser supports WebGL 2 and graphics acceleration is enabled.
