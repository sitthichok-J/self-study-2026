// อัปเดต baseline snapshot (ใช้ได้ทั้ง Windows และ Linux): UPDATE_SNAPSHOT=1 แล้วรันเทสต์
import { spawnSync } from 'node:child_process';
const r = spawnSync(process.execPath, ['--test'], { stdio: 'inherit', env: { ...process.env, UPDATE_SNAPSHOT: '1' } });
process.exit(r.status ?? 1);
