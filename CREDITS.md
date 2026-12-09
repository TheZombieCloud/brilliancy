# Credits

## Shipped with the game

**Chess pieces** ([src/assets/pieces](src/assets/pieces)). The standard set by Colin M.L.
Burnett ("Cburnett"), from Wikimedia Commons, used under the BSD 3-clause option of its
licence. Recoloured by [scripts/make-pieces.mjs](scripts/make-pieces.mjs).

> Copyright (c) Colin M.L. Burnett. All rights reserved.
>
> Redistribution and use in source and binary forms, with or without modification, are
> permitted provided that the following conditions are met:
>
> 1. Redistributions of source code must retain the above copyright notice, this list of
>    conditions and the following disclaimer.
> 2. Redistributions in binary form must reproduce the above copyright notice, this list
>    of conditions and the following disclaimer in the documentation and/or other
>    materials provided with the distribution.
> 3. Neither the name of the author nor the names of its contributors may be used to
>    endorse or promote products derived from this software without specific prior
>    written permission.
>
> THIS SOFTWARE IS PROVIDED BY THE AUTHOR "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES,
> INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
> A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY
> DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING,
> BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR
> PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY,
> WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
> ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY
> OF SUCH DAMAGE.

**Fonts** ([src/assets/fonts](src/assets/fonts)). Fraunces, by the Fraunces Project
Authors, and Outfit, by the Outfit Project Authors. Both under the SIL Open Font Licence
1.1. The licence files sit next to the fonts.

**chess.js** 1.4.0, by Jeff Hlywa. BSD 2-clause.

These notices have to go out with the game. `npm run build` gathers them into
`dist/licences.txt` ([scripts/make-licences.mjs](scripts/make-licences.mjs)).

**Positions** ([src/data/positions.json](src/data/positions.json)). Taken from games in
the [Lichess open database](https://database.lichess.org/) (January 2013), which Lichess
releases under CC0.

**Thunder** ([src/assets/sounds/thunder.mp3](src/assets/sounds/thunder.mp3)). The first
seven seconds of "Thunder #1" by Joseph Sardin, from
[BigSoundBank](https://bigsoundbank.com/thunder-s2718.html), which releases its sounds
under CC0. It asks for no credit and I am giving one anyway.

Everything else in the game (the scene, the interface, the rest of the sound) is drawn or
synthesised by the game's own code. There are no other image or audio files.

## Used to make the positions, not shipped

**Stockfish** 19, through the `stockfish` npm package (stockfish.js). GPL-3.0. It judged
every move offline. The game ships the resulting numbers, not the engine.

**Maia-3**, from the Maia project (CSSLab, University of Toronto), with the model file
taken from the
[maia-platform-frontend](https://github.com/CSSLab/maia-platform-frontend) repository. It
estimated what share of players would choose each move. The game ships those shares, not
the model. I have not checked the terms the model is released under: read that
repository's licence before publishing, and before passing the model itself on.

**onnxruntime-web** 1.31 (MIT), to run Maia-3 in Node.

## Tools

Vite, TypeScript and Vitest.
