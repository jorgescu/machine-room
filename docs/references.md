# Reading and provenance

The Reed-8 bit layout, assembly examples, interpreter, SVG diagram and scheduler are original to this release. The following teaching materials informed the choice of scope and interaction. No code, images, exercises, ROMs or source data from them are bundled.

- Nisan and Schocken's *The Elements of Computing Systems* provides a hardware-to-instruction teaching context. The processor in its architecture project is Hack. Reed-8 has its own formats and semantics. [Nand to Tetris, Project 5](https://www.nand2tetris.org/project05)
- Bryant and O'Hallaron's *Computer Systems: A Programmer's Perspective* provides a reference for machine-level representation and memory hierarchy. [Authors' site](https://csapp.cs.cmu.edu/3e/home.html)
- Arpaci-Dusseau and Arpaci-Dusseau's *Operating Systems: Three Easy Pieces* covers threads, locks and concurrency bugs. [Authors' edition](https://pages.cs.wisc.edu/~remzi/OSTEP/)
- The Red Blob Games graph exploration and VisuAlgo sorting controls were reviewed as examples of changing an input and inspecting the resulting steps. [Red Blob Games](https://www.redblobgames.com/pathfinding/a-star/introduction.html) · [VisuAlgo](https://visualgo.net/en/sorting)

The browser runtime has no third-party package dependency. The build uses TypeScript 5.9.3 (Apache-2.0) and esbuild 0.25.12 (MIT). Their distributions come separately through the npm lockfile. Optional browser QA uses Playwright, installed separately. No third-party font binaries or icon sets are shipped. No open-source license for the original project code was selected in this phase.
