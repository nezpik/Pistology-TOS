# Pistology

A 3D viewer for BAPLIE bayplans. Open a BAPLIE file and see the ship with every container in its cell. Import the ship plan and the stow is checked against the real slots, reefer plugs and stack limits.

**To use it, open [`dist/pistology.html`](dist/pistology.html) in a browser.** It is one file, needs no server or install, and sends nothing anywhere. It starts with sample data. Drop your own files on the page.

## Files it reads

| File | Format |
| --- | --- |
| Bayplan | BAPLIE 2.x (D.95B) and 3.x (D.13B) |
| Ship plan | [Open Vessel Definition](https://github.com/tedivo/OpenVesselDefinition) JSON |

The reader follows the SMDG guides for 2.2.1 and 3.1.1, including break-bulk, folded flats sharing a cell, bundles and closed slots. Ro/ro cells (nine digits) are reported but not drawn.

Without a ship plan, the hull is estimated from the cargo. It is a sketch for orientation, not the vessel's lines. `examples/` has two port calls, the first at Agadir, and a ship plan for a made-up ship.

## What it does

- Colours units by discharge port, weight, type, carrier, dangerous goods, check result or change.
- Lists stow faults. Click one to see its containers through the stow. Save the list as CSV.
- Shows bay plans, free slots, and weight by side and by bay.
- Steps through the voyage: pick a port to see what is left on board, or reorder the ports and see which units then block others.
- Puts the ship in the port of Agadir, to scale, and shows which berths can take it.
- Compares with the plan from the previous port: loaded, discharged and shifted.

## The port of Agadir

The commercial port is drawn around the ship when the plan's port or next port is `MAAGA`. For any other plan, press **Agadir**. Choose a berth, turn the ship, set the tide and enter the draught: the ship floats at that level and the panel says whether it fits.

| Berth | Quay | Depth at chart datum | Cargo |
| --- | --- | --- | --- |
| Quai Nord | 462 m | 10.5 m | Containers, citrus, cruise ships |
| 12 to 14 | 500 m | 10.5 m | Dry bulk, citrus, general cargo |
| Ro-Ro | 160 m | 10.5 m | Ro-Ro, citrus, general cargo |
| 17 and 18 | 320 m | 15.0 m | Cereals, minerals, liquid food bulk |
| West terminal | 336 m | 15.5 m | New multipurpose quay, concession still open in 2026 |

What the figures rest on:

- **Outline:** shores, breakwaters, buildings and roads come from OpenStreetMap, simplified to about 2 m. © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL), through [OpenMapTiles](https://openmaptiles.org/) and [OpenFreeMap](https://openfreemap.org/).
- **Berths:** the [ANP infrastructure page](https://www.anp.org.ma/fr/port/agadir/page/PortInfrastructure) and press reports, read as search excerpts and not on the pages themselves. The quays measured on the map agree: 667 m against 660 on the east side, 655 m against 656 on the west, 498 m against 462 on the north.
- **Conflicts:** the new terminal is given as 336 m and [366 m](https://aujourdhui.ma/economie/port-dagadir-le-nouveau-terminal-quasiment-pret); 336 fits the map. Quai Nord is also listed as berths 15 and 16, 300 m, which leaves out its extension.
- **Which berth is where** follows from the listing order and those lengths. No source found maps the numbers.
- **Quay height** is 6.15 m above datum, from [a history of the port](http://mfd.agadir.free.fr/portdagadir/Construction%20du%20port/partie3/troisiemepartie.html) for one quay, and assumed for the rest.
- **Ships:** 222 by 30 m (MSC Cordelia III, expected October 2026) and 223 by 32, 172 by 27 m from [VesselFinder](https://www.vesselfinder.com/ports/MAAGA001); 148 by 23 m (a former CMA CGM Agadir). [Shipnext](https://shipnext.com/port/agadir-maaga-mar) gives a 200 m length limit, which these ships contradict, so it is not applied.
- **Made up:** building heights, crane positions, yard stacks and the two grey ships' looks.

The fit check compares length with the quay, and draught plus 10% with the depth and up to 3.3 m of tide. The 10% is a rule of thumb, not a port rule. It does not cover the approach channel, turning room or crane reach. Not for navigation.

## Checks

- **File:** cut short, segment count, missing cell, number, weight or port, repeated container or cell, check digit, length against bay number.
- **Stow:** unsupported units, 20 ft on 40 ft, stowed on an overheight unit, heavy on light, units blocking an earlier port.
- **Dangerous goods:** class pairs from the general segregation table (IMDG 7.2.4), with subsidiary risks and a simplified distance rule. Limited quantities are left out. It does not read the entry for each UN number.
- **With a ship plan:** slot exists and takes the length, reefer plug, stack weight.

These are screening checks. They do not cover stability, lashing or strength, and do not replace the loading computer or the dangerous goods manifest.

BAPLIE files do not carry the port rotation, so the order is estimated from the stow. Correct it with the arrows in the voyage strip.

## Build

The parser, checks, layout, camera and picking are written in [Blood](https://github.com/anomalyco/blood) and compiled to WebAssembly. JavaScript only draws and handles input. There are no other libraries.

You need Blood 0.0.19, and Clang and `wasm-ld` 19 or newer. Blood is pre-alpha, so other versions may not compile this.

```sh
./build.sh      # writes dist/pistology.html and the dist/pistology command
blood test
```

The same core runs from the command line:

```sh
dist/pistology check plan.edi ship.json   # lists faults
dist/pistology port plan.edi ship.json    # berths of Agadir it fits
dist/pistology diff before.edi after.edi
dist/pistology json plan.edi
```
