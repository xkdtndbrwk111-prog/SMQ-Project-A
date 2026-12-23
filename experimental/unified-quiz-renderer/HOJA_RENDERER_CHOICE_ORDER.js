/* HOJA 1.5 game-only choice presentation, 2026-12-23.
 * The game already selects three options and scores by immutable choice ID.
 * The approved renderer used to filter the omitted option but draw the other
 * options in source order. Shuffle only the selected three options for each game show.
 * Keep approved content, IDs, omissions, OX/SHORT and standalone review unchanged.
 */
(function () {
  'use strict';
  if (window.HOJA_RENDERER_CHOICE_ORDER_V1) return;
  const api = window.HOJA_APPROVED_RENDERER;
  if (!api || typeof api.show !== 'function' || typeof api.load !== 'function')
    throw Error('HOJA_CHOICE_ORDER_RENDERER_REQUIRED');
  const canonicalById = new Map();
  function shuffled(choices) {
    const result = choices.slice();
    for (let i = result.length - 1; i > 0; --i) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
  window.HOJA_APPROVED_RENDERER = Object.freeze({
    ...api,
    load(payload) {
      const result = api.load.call(this, payload);
      canonicalById.clear();
      return result;
    },
    show(input) {
      const index = DATA_CONCISE.findIndex(q => q.id === input?.questionId);
      const q = DATA_CONCISE[index];
      if (!q || q.type !== 'MCQ' || !Array.isArray(q.choices))
        return api.show.call(this, input);
      // DATA_CONCISE belongs to the iframe, not the source/host scorer.
      // Replacing the question, rather than mutating its choices, also leaves
      // the original review data intact even when both arrays share objects.
      if (!canonicalById.has(q.id)) canonicalById.set(q.id, q.choices.slice());
      const canonical = canonicalById.get(q.id);
      if (window.HOJA_APPROVED_RENDERER_CAPTURE) {
        // Keep the host-selected excluded distractor. If none is provided,
        // match the bridge's canonical fallback (last wrong choice).
        const wrong = canonical.filter(c => c.id !== q.answer.choiceId);
        const omitted = wrong.find(c => c.id === input?.omitChoiceId) || wrong[wrong.length - 1];
        if (canonical.length === 4 && omitted && wrong.length === 3) {
          const visible = canonical.filter(c => c.id !== omitted.id);
          DATA_CONCISE[index] = {...q, choices: [...shuffled(visible), omitted]};
        }
      } else if (q.choices.some((c, i) => c !== canonical[i])) {
        DATA_CONCISE[index] = {...q, choices: canonical.slice()};
      }
      try {
        return api.show.call(this, input);
      } catch (error) {
        DATA_CONCISE[index] = q;
        throw error;
      }
    }
  });
  window.HOJA_RENDERER_CHOICE_ORDER_V1 = true;
})();
