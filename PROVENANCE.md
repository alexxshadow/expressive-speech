# Source and distribution review

This is a private local candidate. No licence has been selected or granted and no registry name has been reserved. Owner review of code ownership, naming and distribution terms is outstanding. The package is marked private.

- The sampler is a TypeScript port of the supplied in-house Swift articulation, audio feature analysis and pose composition algorithms. The transport and structural morph adapter are TypeScript implementations. The design preserves the source timing and calibration conventions. The owner must confirm rights to those algorithms before distribution.
- TypeScript 5.9.3 (Apache-2.0) and esbuild 0.28.2 (MIT) are build tools. There are no third-party runtime imports. ARKit and Three.js references describe interoperability. Neither framework is included.
- The demonstration character uses original procedural canvas paths and system fonts. A mathematical oscillator and seeded noise generate test tones locally. No voice recording, synthetic-voice service, learned model, rig file, photo, application resource or test recording is part of this repository. No public audio rights are claimed. Users must have permission for any audio or timings they load.
- Tests generate their own PCM. The npm file list permits the compiled library, declarations, package metadata and documentation. Demo files and test sources remain in the editable checkout. Release review should inspect the exact packed archive again if those inputs change.

## Version 0.2.0

The TypeScript sources, build script, compiler settings, CLI and tests are the canonical 0.2.0 snapshot. The original 0.1.0 procedural example was adapted for authored phrase spans, file-local playback and pointer interaction. The identifier in the curves schema is part of the compatibility contract. The demo uses new synthetic timing examples. No exclusive rights or distribution permission are implied.

## Version 0.3.0
The optional browser adapter adds local decode, media-clock binding and automatic Three.js-compatible morph weight application. The core algorithms are unchanged. The public-facing hosted demonstration is separate from this repository; no character assets or speech recordings are vendored here. Packaging remains private and no new distribution licence is granted.

## Version 0.4.0
The optional server-only ElevenLabs integration includes the CMU Pronouncing Dictionary from [upstream commit 74790861](https://github.com/cmusphinx/cmudict/tree/74790861f652b15e4ac49015a90074ad62a27690) under its redistribution conditions; see third-party/CMUDICT-LICENSE.txt. No third-party runtime imports or provider code are included. The core and browser do not bundle the dictionary or contact ElevenLabs. The server helper calls the documented ElevenLabs API with the host account key. Word timestamps are supplied by the provider; phoneme durations are estimates.
