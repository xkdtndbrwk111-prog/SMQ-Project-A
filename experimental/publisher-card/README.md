# English publisher card layout

Review-only candidate based on deployed Game.html v426 SHA-256 `e4955f168bff9484e72a748c1dd34ce58b63c237e334a08088dd532a6ca1f910`. `build_candidate.py` rejects every other baseline and only changes the Game.html UI rendering path. The original LIST row name, selected publisher key, request IDs and metadata stay untouched. The displayed publisher/author are read by exact LIST name; no hardcoded publishers or extra requests. If author metadata is absent the author element is omitted.

The candidate SHA-256 is `c7d16108207ed966a93abc2946e721f137d7c6c4127f704149d8864598a0321c`. Two independent builds match; a modified baseline was rejected. The teacher reviewed and approved the isolated preview.

`verify_browser.cjs` checks current grade 5/6 English publisher groups at 1920×1080, 1280×720, 1024×768 and 390×844, with real catalog-derived test data: text, author 80% ratio, no line breaks, aligned positions, count and original selection key. `verify_synthetic.cjs` checks future publishers, two authors for one publisher, a long author on a narrow screen, absent author and no extra calls. Both passed. The tests use the local mock and do not touch live data.
