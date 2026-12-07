import fs from 'node:fs'
import path from 'node:path'
import PublicHomeModel from '@/components/PublicHomeModel'
import { validatePublicModel } from '../../../scripts/lib/public-model.mjs'

export const metadata = { title: '逛逛这个家', alternates: { canonical: '/home-3d/' } }
export default function Home3D() {
  const model = validatePublicModel(
    JSON.parse(fs.readFileSync(path.join(process.cwd(), 'content/home.json'), 'utf8')),
  )
  return (
    <div className="share-tour">
      <h1 className="sr-only">逛逛这个家</h1>
      <PublicHomeModel model={model} />
    </div>
  )
}
