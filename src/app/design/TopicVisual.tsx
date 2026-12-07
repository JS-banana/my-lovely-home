import HomeArtwork from '@/components/HomeArtwork'
import SmartSceneVisual from '@/components/SmartSceneVisual'

export const topicCaptions: Record<string, string> = {
  'smart-home': '从回家、经过到睡前，先梳理哪些时候希望灯光更顺手。',
  network: '设备之间的角色与链路示意：主路由经有线回程连接各节点，并保留光纤与直连扩展空间。',
}

export default function TopicVisual({ topic, priority }: { topic: string; priority?: boolean }) {
  if (topic === 'design') return <HomeArtwork scene="study" priority={priority} />
  if (topic === 'smart-home') return <SmartSceneVisual />

  return (
    <div
      className="share-network-visual"
      role="img"
      aria-label="有线 Mesh 关系示意，主路由通过有线回程连接无线节点与预留点位，并示意光纤与直连扩展"
    >
      <svg viewBox="0 0 440 224" aria-hidden="true" focusable="false">
        <path className="share-network-path" d="M220 63v69M79 132V96h282v36M35 205h25" />
        <path className="share-network-fiber" d="M207 63v69m0-45H67v45M184 205h25" />
        <path className="share-network-direct" d="M79 172v15h141v-15m103 33h25" />
        <circle cx="220" cy="96" r="4" />
        <rect className="share-network-router" x="148" y="17" width="144" height="46" rx="9" />
        <rect x="19" y="132" width="120" height="40" rx="8" />
        <rect x="160" y="132" width="120" height="40" rx="8" />
        <rect className="share-network-reserved" x="301" y="132" width="120" height="40" rx="8" />
        <text x="220" y="41">
          有线主路由
        </text>
        <text x="79" y="153">
          有线节点 A
        </text>
        <text x="220" y="153">
          有线节点 B
        </text>
        <text x="361" y="153">
          预留点位
        </text>
        <g className="share-network-legend">
          <text x="69" y="206">
            有线回程
          </text>
          <text x="218" y="206">
            光纤预留
          </text>
          <text x="357" y="206">
            直连备用
          </text>
        </g>
      </svg>
    </div>
  )
}
