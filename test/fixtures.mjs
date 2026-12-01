// Fixtures shared by the tests. characters/* is gitignored (real characters stay on the owner's machine),
// so tests never load a real character: they use this fake one and a tiny 9:16 picture.
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const FIXTURE_PORTRAIT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'portrait.jpg');

export async function testCharacter(patch = {}) {
  return {
    id: 'test', name: 'Test', job: 'nhân viên văn phòng', appearance: 'Người Việt 30 tuổi, tóc đen ngắn.',
    personality: ['vui tính'], outfits: {home: 'áo thun trắng'}, portrait: FIXTURE_PORTRAIT,
    body: 'Dáng người cân đối, cao khoảng một mét bảy mươi, vai thẳng.',
    presence: 'Ánh mắt tự tin, nụ cười tươi, dáng đứng thẳng, ánh sáng mềm.',
    concepts: {'satin-champagne': {outfit: 'áo khoác navy mặc trong áo thun trắng, quần kaki be', hair: 'tóc đen ngắn gọn gàng', makeup: 'da sáng tự nhiên'}},
    ...patch,
  };
}
