# Pistology

A 3D viewer for container ship bayplans. Open a BAPLIE file or a MACS3 load report and see the ship with every container in its cell. Import the ship plan and the stow is checked against the real slots, reefer plugs and stack limits.

**To use it, open [`dist/pistology.html`](dist/pistology.html) in a browser.** It is one file, needs no server or install, and sends nothing anywhere. It starts with sample data. Drop your own files on the page.

## Files it reads

| File | Format |
| --- | --- |
| Bayplan | BAPLIE 2.x (D.95B) and 3.x (D.13B) |
| Load report | PDF saved from the MACS3 loading computer |
| Ship plan | [Open Vessel Definition](https://github.com/tedivo/OpenVesselDefinition) JSON, or a load report of the same ship |
| Stowage instructions | MOVINS 2.x (D.95B), see below |
| Yard stock, truck appointments, quay tally and stops of work | Excel (.xlsx), [model](examples/yard-model.xlsx) and [filled example](examples/yard-stock.xlsx) |

The reader follows the SMDG guides for 2.2.1 and 3.1.1, including break-bulk, folded flats sharing a cell, bundles and closed slots. Ro/ro cells (nine digits) are reported but not drawn.

Without a ship plan, the hull is estimated from the cargo. It is a sketch for orientation, not the vessel's lines. `examples/` has two port calls of a made-up ship, the first at Agadir, with its ship plan, and two smaller ships coming to Agadir.

### Load reports

The bay plan in a MACS3 load report is a drawing, so the viewer reads the boxes back out of the lines and colours.

- **From the drawing:** cell, length, high-cube, reefer, loading and discharge port, and weight to the whole tonne for what is loaded at this port. Also the ship's slots, so no separate ship plan is needed.
- **From the lists:** numbers, types, weights and set temperatures of the reefers. The dangerous goods list is read the same way, but has not been tried on a report that has any.
- **Checked:** the count per bay, sizes, reefers and total weight are compared with the report's own figures. A difference is shown as a warning.
- **Not in the report:** numbers of the other containers, stack weight limits, reefer plugs, the ship's length and draught, and anything but place and size for cargo that was on board already. That cargo is shown in grey and left out of the weight and restow checks.
- **Worked out:** empties, when the number of very light units equals the report's count, and the deckhouse, placed at the engine room. The hull is still an estimate.

It was built against one report, version 1.1.76. Other versions or layouts may read partly or not at all. Scans cannot be read. To add numbers and ports for the rest, open the BAPLIE and import the report as its ship plan, or drop both together.

## What it does

- Colours units by discharge port, weight, type, carrier, dangerous goods, check result or change.
- Lists stow faults. Click one to see its containers through the stow. Save the list as CSV.
- Finds a container by number, or a cell such as `060102`.
- Shows bay plans, free slots, and weight by side and by bay.
- Steps through the voyage: pick a port to see what is left on board, or reorder the ports and see which units then block others.
- Has a dark and a light mode, and remembers the choice.
- Speaks English and French. It starts in the browser's language, and the button at the top right switches without losing anything. Checks, berths and messages are translated too, and the CSV uses semicolons in French. The command line stays in English. The French is in `web/fr.js`.
- Puts the ship in the port of Agadir, to scale, and shows which berths can take it.
- Opens several plans at once and sails the ships in and out of the port together.
- Compares with the plan from the previous port: loaded, discharged and shifted.

## The port of Agadir

The commercial port is drawn around the ship when the plan's port or next port is `MAAGA`. For any other plan, press **Agadir**. Choose a berth, turn the ship, set the tide and enter the draught: the ship floats at that level and the panel says whether it fits.

| Berth | Quay | Depth at chart datum | Cargo |
| --- | --- | --- | --- |
| Quai Nord | 462 m | 10.5 m | Containers, citrus, cruise ships |
| 12 to 14 | 500 m | 10.5 m | Coal, citrus, general cargo, cruise ships |
| Ro-Ro | 160 m | 10.5 m | Ro-Ro, citrus, general cargo, cruise ships |
| 17 and 18 | 320 m | 15.0 m | Cereals, ores, liquid food bulk, cruise ships |
| West terminal | 336 m | 15.5 m | New multipurpose quay, concession still open in 2026 |

Where the figures come from:

- **Berths:** the port authority's [infrastructure page](https://www.anp.org.ma/fr/port/agadir/page/PortInfrastructure) (ANP). The west terminal is from ANP's [project page](https://www.anp.org.ma/fra/ChantiersInfrastructures/Chantier%20Agadir%201.html); the press also quotes 366 m. ANP lists Quai Nord as berths 15 and 16, 300 m. The 462 m includes the extension opened in 2016 and comes from the press.
- **Tides:** spring tides run from 0.40 to 3.95 m and neaps from 1.45 to 2.94 m, from the port's [operating regulation](https://www.anp.org.ma/fra/Documents%20partages/Lois_et_reglementation/Reglementations_portuaires/Reglement_dexploitation_port_Agadir.pdf), article 4.
- **Ships:** ANP's list of authorised movements, 249 calls from 14 February to 23 December 2026. Lengths and beams were looked up by IMO number in public vessel databases for the ten shown and the other large MSC ships, not for every caller.
- **Outline:** shores, breakwaters, buildings and roads from OpenStreetMap, simplified to about 2 m. © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL), through [OpenMapTiles](https://openmaptiles.org/) and [OpenFreeMap](https://openfreemap.org/). Its quays agree with the berth list: 667 m against 660 on the east side, 655 m against 656 on the west, 498 m against 462 on the north.
- **Quay height:** 6.15 m above datum, from [a history of the port](http://mfd.agadir.free.fr/portdagadir/Construction%20du%20port/partie3/troisiemepartie.html) for one quay, and assumed for the rest.
- **Inferred:** which berth is where, from the order of the list and those lengths.
- **Grain silo** behind berths 17 and 18, run by [SOSIPO](http://www.sosipo.com/terminal-cerealier-de-la-sosipo-au-port-dagadir/): 40,000 t, in ten round cells of 3,700 t and three of 1,000 t between them, fed by two unloaders of 600 t/h and a conveyor. The figures are from [ONICL](https://www.onicl.org.ma/portail/filiales/) and [its report of 2000](https://pdfslide.fr/documents/rapport-55a74f3fa8dcd.html), read through search results and not on the pages themselves. The map shows no building there, so the silo stands on the plot its truck road goes round, and its size is worked out from the tonnage. A planned extension of 30,000 t is not drawn. The grain carrier alongside, the crane with a grab and its hopper show how the berth works; their places are made up.
- **Gantries:** two of 40 t, on the quay the yard is behind. A container ship goes to berths 12 to 14 first.
- **Bulk zone** past the depots of empties, outside the yard's fence at berth 12. A plan of the terminal and local knowledge put it there; its outline is the ground left between the yard and the water. Coal is from ANP's list for berths 12 to 14. Empty lorries come one by one under the hopper, which the crane fills from the ship, and leave full. Click the zone's name to see five go through; they also move with the trucks' clock. The bulk ship is there only when one ship is open, and not beside a ship over 290 m at berths 12 to 14. The heaps, the times, the number of lorries and the ship's place are made up.
- **Made up:** other building heights, where the cranes stand along the quay, and where the four grey ships lie. They are MSC Olia, CMA CGM Dakhla, Pan Topaz and Rix Onyx, to scale.

### The container yard

**Yard** shows the ground behind the Ro-Ro berth and berths 12 to 14 from above, with the quay along the foot. It follows a plan of Marsa Maroc's yard and the description that goes with it:

| Zone | Use | Rows |
| --- | --- | --- |
| A, B | 40 ft and 20 ft reefers | 23, 19 |
| C, D, E | 40 ft dry | 20, 19, 14 |
| F | 20 ft dry | 11 |
| ZE | Stuffing and stripping | 2 |
| ZI1, ZI2 | Truck interchange | |
| VD | Customs inspection | |
| DV1, DV2 | Empties depots | |
| RV1, RV2, RV3 | Empties repair | |

The cold store, Magasin C, the workshop (Atelier), the operations office (EXP), a fuel station and a washing area are there too. Full containers stand up to three high and empty ones up to four; straddle carriers move them.

Click a zone's label, or its line in the Port tab, to go to it. Bases A to F then show every address, one level at a time, with full and empty places counted. Click a place in the grid or a container in 3D to see what stands there, or type a container number or an address in the search box. An address such as `B012A07` is base B, row 012, level A (the lowest of three) and pile 07. A 40 ft container takes two piles and goes by the even one.

- **Fitted:** the plan has no scale. Its cold store and Magasin C match two buildings of OpenStreetMap to a few metres, and its gaps between bases A to D match the cross roads, so the zones are fitted between those. EXP and the workshop take the outlines the map has at their place. Service roads that would cross a zone are left out.
- **Made up:** the example stock, the number of places in a row, which end of a base rows and piles are counted from, the fence, the trucks and where the machines are.

### The yard's containers

The yard starts with a made-up stock. **Open Excel stock** in the Port tab, or a workbook dropped on the page, replaces it. **Excel model** saves an empty workbook to fill in, with drop-down lists and a guide sheet:

| Sheet | One row per | Columns |
| --- | --- | --- |
| Parc | container in the yard | **Numéro Conteneur**, **Adresse**, Code ISO, P/V, Armateur, Agent Maritime, Sens, Poids brut (kg), Température (°C), Numéro Scellé, Séquencé, Accord Douane, Date/Heure, Statut |
| Historique | operation | **Numéro Conteneur**, **Type Opération**, P/V, Armateur, Agent Maritime, Type Ordre, Reference Ordre, Voie, **Date/Heure**, Terminal, **Statut** |

Columns in bold are needed. Their order, accents and case do not matter, titles above them are skipped, and the usual French and English names are understood. A history alone is enough: the containers whose last completed operation is an entry are taken to be in the yard. A container outside bases A to F has its zone's code as its address, such as `DV1`.

The file is checked for containers listed twice, shared or impossible addresses, containers with nothing underneath, the wrong length or type for the base, wrong check digits, unknown statuses and containers that have left according to their history.

A status is one of five. The first four follow each other: **Enregistré** (entered in the system), **Activé** (ready to be handled), **En cours** (the straddle carrier has started) and **Exécuté** (it has confirmed the end). **Suspendu** is a container held by an identification fault or by customs or the client. The yard can be coloured by status.

**Containers** in the 3D view searches by number, address, zone and status. A container opens on its details and its history, latest operation first.

### Truck appointments

The **Trucks** tab holds the day's truck appointments (rendez-vous). It starts with a made-up high-season day of 300 trucks. These sheets of the Excel model, or a workbook with only the first, replace it:

| Sheet | One row per | Columns |
| --- | --- | --- |
| Rendez-vous | truck and container | **Date**, **Heure**, **Matricule Camion**, Numéro Conducteur, Transporteur, **Numéro Conteneur**, **Opération**, Terminal, Stationnement (min), Urgent, Numéro Bon, Statut, Blocage, Arrivée réelle, Bon remis, Entrée réelle, Sortie réelle |
| Réglages | setting | **Réglage**, Rapide, **Moyen**, Lent |
| Incidents | stop of work | Date, **Début**, **Fin**, **Incident**, Note |

The plate number is needed and the driver's number is optional. **Livraison** is a truck that collects a container, **Réception** one that brings it. Two rows with the same plate and time are one truck. The letter of a plate may be Arabic. An hour may be typed as `10:35`, `10h35` or `2:30 PM`, or as a slot such as `10h-11h`, which counts from its start. A truck with an arrival and no date or hour came without an appointment. Appointments are read, not edited: change the workbook and open it again. A file with only the yard or only the appointments joins the other one already open.

Every truck follows the same route. It joins the line on the road, shows its papers at the one desk of the taxation office, gets its bon, and waits for the entrance of the restricted zone, where the police and an agent check it in. It waits near ZI1 or ZI2 if they are busy, has its bon stamped there by the storekeeper, is loaded or unloaded, and is checked out at the exit. ZI1 and ZI2 take trucks in turn. Move the clock to see where each truck stands in 3D, coloured by stage. The line stops at the entrance of the restricted zone and runs back round RV1, past the taxation office on its left; the truck whose papers are being done stands beside the office. Past the 25 places it is two abreast and goes on down the port road, for about 280 trucks. Click a truck, or type its plate number in the search box, for its times and its container.

**The same day in several ways.** A table compares the day with everyone coming when they want, with the appointments, with the full hours spread, with one truck in five ignoring its hour, and with no incident or paper problem. Each gives the longest line, the average wait and when the last truck is out, as a range from a fast day to a slow one. Pick a row to see it in 3D.

**The limit of each hour.** The chart shows the trucks booked in each hour against how many can pass, which an incident or closing hours lower. Trucks over the limit are listed with the nearest hour that has room, and a day with too many trucks for all its hours is said to be so.

**Rules.** Urgent trucks go first. A truck more than 15 minutes early or late, or without an appointment, goes after those on time. A truck held up by its papers keeps its place on the road while the desk takes the next one.

**Times.** Nobody knows how long a truck takes on a given day, so every figure is a range. The fast, medium and slow minutes are estimates to correct in the Réglages sheet, as are the desks, lanes, places, opening hours and tolerance. Times noted in the Rendez-vous sheet replace what is worked out for that truck, and eight or more of them replace the estimates. Statuses count too: the clock starts at the moment the file stands for, with every truck where it puts it.

- **Checked:** missing plates and dates, hours and days with too many trucks, a line longer than the road, trucks held up, early, late or without an appointment, parking longer than booked or outside 5 to 30 minutes, a truck or a container booked twice, a truck that went in without a bon, times out of order, settings and incidents that cannot be used, and a container that is not in the yard, is suspended, has no customs clearance, stands under others or is already there.
- **Assumed:** all the minutes until the file gives real ones, one lane in and one out, two trucks at a time in each interchange zone, and the waiting lanes. TOS trouble is taken to stop taxation and the entrance, and a power cut everything. The drive from the office to the entrance is not counted. The office and the entrance are placed from local knowledge, and their sizes are made up. Trucks are placed by calculation; nothing is tracked.

### The quay

The **Quay** tab holds what is written down beside the ship. The example ships come with made-up lists. These sheets of the Excel model, or a workbook with only them, replace those:

| Sheet | One row per | Columns |
| --- | --- | --- |
| Pointage | container that came off or went on | Date, Shift, Navire, **Opération**, **Numéro Conteneur**, Code ISO, P/V, Numéro Scellé, Position, Avaries / Réserves |
| Arrêts | stop of work | **Date**, Shift, Navire, Opération, **Cause**, **Durée (min)**, Remarque |

**Tally.** It is compared with the orders of the open MOVINS. Without one, a plan arriving at Agadir gives what to discharge, and a plan leaving it what was loaded there. The tab lists containers that are missing, not in the plan, tallied twice, under the wrong operation, of another type or in another cell, and the damage noted. A number that is one slip away from a missing one is shown as probably that one. One file can hold several ships, and each ship gets its own rows. **Save CSV** writes the differential statement. Load reports leave out most container numbers, so little of them can be compared.

**Stops.** Minutes lost by cause, shift, ship and operation. The causes are a list to choose from, and any other words are kept as they are.

**Ship's documents.** The latest times for what the agent and the terminal must send, from the port's [operating regulation](https://www.anp.org.ma/fra/Documents%20partages/Lois_et_reglementation/Reglementations_portuaires/Reglement_dexploitation_port_Agadir.pdf), articles 22, 76, 77, 101 and 176. Enter the times of the call to get the dates. They are not saved.

### Stowage instructions (MOVINS)

A MOVINS tells the terminal what to do with a ship: discharge (`DIS`), shift (`SHI`), restow (`RES`), load (`LOA`) and change the port of discharge (`COD`). It has no plan of its own and applies to the BAPLIE already received. Open the BAPLIE, then the MOVINS, or drop both together. The Changes tab lists the orders and shows the ship before and after the work, coloured by order, and the Checks tab judges the plan that results. To try it, open `arrival-algeciras.edi` and `orders-algeciras.edi` in `examples/`.

- **Orders are checked too:** cargo that is not on board or stands in another cell, cargo for this port left on board, two orders for one unit, and loads into cells to avoid.
- **Loads are looked up in the yard,** with their address, status and customs clearance.
- **Left open:** a load may give a cell without a container number. A unit restowed to a bay rather than a cell (`041****`) is listed but not drawn after the work.
- **Listed only:** cells given up (`EXC`), spare cells (`BAL`) and cells to avoid (`VOI`). The first two change an earlier MOVINS.
- **Writing one:** compare two plans, then **Save as MOVINS**. Containers are matched by number, so those without one are left out. Sender and recipient codes are placeholders to agree with your partner.

It follows the SMDG guide [MOVINS 2.1.2](https://smdg.org/wp-content/uploads/MIGs/MOVINS/SMDG_MIG_MOVINS_D95B_2.1.2.pdf).

### Several ships

Select or drop several BAPLIE files together, up to 12 ships. Ship plans in the same selection are matched by ship name or IMO number. **Add ships** in the Ships tab adds more. To try it, open the three Agadir plans in `examples/`: `departure-agadir.edi`, `arrival-algeciras.edi` and `arrival-lisbon.edi`.

A plan from `MAAGA` leaves, one with next port `MAAGA` arrives, and any other is taken as an arrival. Change that, the berth and the order in the Ships tab, then press **Sail**. Click a ship to open its plan. A ship that has no room or not enough water stays put and says why.

- **From the port's [operating regulation](https://www.anp.org.ma/fra/Documents%20partages/Lois_et_reglementation/Reglementations_portuaires/Reglement_dexploitation_port_Agadir.pdf):** one ship at a time in the entrance (article 13), one berthing or leaving at a time (article 17), and the fairway buoy's position (article 7).
- **Not published by ANP:** the channel's width and depth and the turning circle. Its berth, project and regulation pages, financial reports and public tender notices for Agadir do not give them. Only the depth at the berth is checked, and the room to swing is measured on the map.
- **Made up:** lanes, speeds, time between ships and waiting places. The tide stands still while ships sail.

The grey ships are left out when there are several.

The fit check compares length with the quay, and draught plus 10% with the depth and tide. The 10% is a rule of thumb, not a port rule. It does not cover the depth of the approach channel or crane reach. Not for navigation.

A plan on arrival does not say what is loaded, nor one on departure what came off. Rows for the side the plan does not cover are counted and not called mistakes. A container tallied off that the plan keeps on board is an error, unless it is also tallied back on.

## Checks

- **File:** cut short, segment count, missing cell, number, weight or port, repeated container or cell, check digit, length against bay number.
- **Stow:** unsupported units, 20 ft on 40 ft, stowed on an overheight unit, heavy on light, units blocking an earlier port.
- **Dangerous goods:** class pairs from the general segregation table (IMDG 7.2.4), with subsidiary risks and a simplified distance rule. Limited quantities are left out. It does not read the entry for each UN number.
- **With a ship plan:** slot exists and takes the length, reefer plug, stack weight.
- **From a load report:** whether the reading adds up, and units above the drawn stack outline.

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
dist/pistology movins before.edi after.edi > orders.edi
dist/pistology orders plan.edi orders.edi ship.json
dist/pistology yard examples/yard-stock.xlsx
dist/pistology json plan.edi
dist/pistology check report.pdf
```
