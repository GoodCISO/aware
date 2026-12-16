
// t_b52e6306 — proves the LOAD-TIME guard actually fires.
//
// The catalogue module is pre-seeded in require.cache with a mutated
// control, so framework-mapper's require() picks up the mutated export
// without touching the working tree.
const path = require('node:path');
const ROOT = process.argv[2];
const catPath = path.join(ROOT, 'src', 'compliance', 'boe-pra-fca-ai-cyber-catalog.js');
const mapPath = path.join(ROOT, 'src', 'compliance', 'framework-mapper.js');

const real = require(catPath);
const mutated = Object.assign({}, real);
mutated.BOE_PRA_FCA_AI_CYBER_CONTROLS = Object.assign({}, real.BOE_PRA_FCA_AI_CYBER_CONTROLS);
mutated.BOE_PRA_FCA_AI_CYBER_CONTROLS['2.3'] = Object.assign(
  {},
  real.BOE_PRA_FCA_AI_CYBER_CONTROLS['2.3'],
  { description: 'REQUIRED regulatory compliance obligation: Named roles and a standing forum own AI-related cyber risk.' }
);

const Module = require('node:module');
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (parent && parent.filename === mapPath && request === './boe-pra-fca-ai-cyber-catalog') {
    return mutated;
  }
  return originalLoad.apply(this, arguments);
};

try {
  require(mapPath);
  console.log('NO_THROW');
  process.exit(0);
} catch (err) {
  console.log('THREW:' + err.name);
  process.exit(3);
}
