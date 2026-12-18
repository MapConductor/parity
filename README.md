# MapConductor parity

The single source of truth for the **structure and behaviour that every
MapConductor SDK shares** — android-sdk, ios-sdk, flutter-sdk and the JS SDKs
(js-sdk-core with React / Vue / Astro).

MapConductor is meant to look the same on every platform: the same layers, the
same parts with the same names in the same places, behaving the same way. This
repository keeps that from drifting. Each SDK repository has it as a submodule
at `parity/` and checks itself against it in CI.

- `manifest/` — the structure: for each part, its layer, and its name and file on
  each platform. `ok` means it must be there; `pending` means it is not yet, with
  a note on where it is now and which step moves it.
- `vectors/` — the behaviour: inputs and expected outputs for the shared
  calculations, run by a small runner in each SDK's own test framework. Each
  case names the function it exercises (`fn`); a runner has an adapter per
  function, and lists the functions still `pending` on its platform (skipped and
  reported, never silently). A runner reads `../parity/vectors` from its package
  (the umbrella repository's submodule) and skips when there is none.

  | Platform | Runner |
  |---|---|
  | android | `android-sdk-core/src/test/java/com/mapconductor/core/parity/ParityVectorsTest.kt` |
  | ios | `ios-sdk-core/Tests/MapConductorCoreTests/ParityVectorsTests.swift` |
  | js | `js-sdk-core/test/ParityVectors.test.mjs` |
  | flutter | `flatter-sdk-core/test/parity_vectors_test.dart` |
- `tools/check.mjs` — compares the manifest with an SDK's sources and fails when
  a part that is `ok` is gone, renamed, or not in the layer the manifest says.
- `PLAN.md` — the plan and its progress (Japanese).

## Use

In an SDK repository (CI):

```sh
node parity/tools/check.mjs --platform android --repo .   # or ios / js / flutter
```

In a workspace with every SDK side by side (this repository next to them):

```sh
node tools/check.mjs --table          # all platforms
node tools/locate.mjs MapViewScope    # where a name is declared on each platform
```

## Rule

To change a shared part: change the manifest (and vectors) here first, then
Android, then the other platforms. A platform that has not caught up yet stays
`pending` in the manifest, visibly.

## License

Apache License 2.0
