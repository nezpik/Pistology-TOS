# Pistology

A 3D viewer for BAPLIE bayplans. Open a BAPLIE file and see the ship with every container in its cell. Import the ship plan and the stow is checked against the real slots, reefer plugs and stack limits.

**To use it, open [`dist/pistology.html`](dist/pistology.html) in a browser.** It is one file, needs no server or install, and sends nothing anywhere. It starts with sample data. Drop your own files on the page.

## Files it reads

| File | Format |
| --- | --- |
| Bayplan | BAPLIE 2.x (D.95B) and 3.x (D.13B) |
| Ship plan | [Open Vessel Definition](https://github.com/tedivo/OpenVesselDefinition) JSON |

The reader follows the SMDG guides for 2.2.1 and 3.1.1, including break-bulk, folded flats sharing a cell, bundles and closed slots. Ro/ro cells (nine digits) are reported but not drawn.

Without a ship plan, the hull is estimated from the cargo. It is a sketch for orientation, not the vessel's lines. `examples/` has two port calls and a ship plan for a made-up ship.

## What it does

- Colours units by discharge port, weight, type, carrier, dangerous goods, check result or change.
- Lists stow faults. Click one to see its containers through the stow. Save the list as CSV.
- Shows bay plans, free slots, and weight by side and by bay.
- Steps through the voyage: pick a port to see what is left on board, or reorder the ports and see which units then block others.
- Compares with the plan from the previous port: loaded, discharged and shifted.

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
dist/pistology diff before.edi after.edi
dist/pistology json plan.edi
```
