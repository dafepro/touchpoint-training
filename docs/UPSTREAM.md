# Uplift and openGym provenance

Touchpoint Training originated in the `training/` directory of [Uplift](https://github.com/dafepro/openGym), the dafepro fork of Duarte Santos’s [openGym](https://github.com/DuarteSantos8/openGym). The first standalone tree combines the [live source](https://github.com/dafepro/openGym/tree/b0e73c5ca76ce25c39016c9ed529231b8f905126/training) with the [player UX review branch](https://github.com/dafepro/openGym/tree/80d0ef14d/training). Its Git history retains changes to the training subtree. Prior immutable releases remain in the fork.

The training UI uses Uplift’s Focus principles for workout controls, timing and logging. Its [soccer drill recommendation engine](RECOMMENDATIONS.md) adapts the fork’s Add exercise ranking. The player runs its own session engine, store and worker at train.quicktrack.cc. The Barlow Condensed font, font license and application license were copied from the fork. See [NOTICE.md](../NOTICE.md) for copyright and attribution.
