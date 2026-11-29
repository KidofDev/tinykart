/**
 * Writes packages/timing-core/fixtures/*.json when GENERATE_FIXTURES=1 (see make-fixtures.ts).
 * Otherwise this suite is a no-op.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FIXTURE_SPECS, makeFixture, serializeFixture } from './make-fixtures';

const enabled = process.env.GENERATE_FIXTURES === '1';

(enabled ? describe : describe.skip)('generate fixtures', () => {
  it.each(FIXTURE_SPECS)('$file', (spec) => {
    writeFileSync(
      join(__dirname, '..', 'fixtures', spec.file),
      serializeFixture(makeFixture(spec)),
    );
  });
});
