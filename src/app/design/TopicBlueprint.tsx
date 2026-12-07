/** 专题核心思路图：以手绘草图与结构蓝图语言直出规划逻辑，文字仅作辅助补充。 */
export default function TopicBlueprint({ topic }: { topic: string }) {
  if (topic === 'design') return <DesignBlueprint />
  if (topic === 'smart-home') return <SmartHomeBlueprint />
  return <NetworkBlueprint />
}

function DesignBlueprint() {
  return (
    <div className="share-blueprint-grid">
      <figure className="share-blueprint-card">
        <figcaption className="share-blueprint-head">
          <span className="share-blueprint-kicker">思路图 01</span>
          <h3>一室三区共存蓝图（俯视平面示意）</h3>
        </figcaption>
        <div
          className="share-blueprint-canvas"
          tabIndex={0}
          role="region"
          aria-label="一室三区共存蓝图画布"
        >
          <svg
            viewBox="0 0 460 328"
            role="img"
            aria-label="小书房一室三区共存俯视思路图：沿窗双人长升降桌、中间共享退椅错身通道、左墙垂直收纳格柜、后墙沙发休息角，以及右侧半开放设备位，散热方向避开沙发并留出开窗路径"
          >
            <defs>
              <marker
                id="bp-arrow-olive"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M1 1.5L8.5 5L1 8.5" className="bp-marker-olive" />
              </marker>
              <marker
                id="bp-arrow-brass"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M1 1.5L8.5 5L1 8.5" className="bp-marker-brass" />
              </marker>
            </defs>

            {/* 房间外框 */}
            <rect x="18" y="34" width="424" height="276" rx="10" className="bp-room" />

            {/* 南侧L型采光窗 */}
            <path d="M36 34H344" className="bp-window" />
            <path d="M18 52V150" className="bp-window" />
            <rect x="108" y="10" width="176" height="22" rx="4" className="bp-badge-sun" />
            <text x="196" y="21" className="bp-text-xs bp-bold">
              南侧 L 型窗 · 保留开窗与百叶路径
            </text>

            {/* 沿窗双人工作区 */}
            <rect x="40" y="48" width="268" height="62" rx="7" className="bp-zone-sun" />
            <text x="174" y="72" className="bp-text-md bp-bold">
              沿窗双人长升降桌
            </text>
            <text x="174" y="92" className="bp-text-xs bp-muted">
              双人并排工作位 · 桌腿内收留底盘余量
            </text>
            {/* 两把座椅示意 */}
            <rect x="86" y="114" width="54" height="20" rx="10" className="bp-chip" />
            <text x="113" y="124" className="bp-text-xs">
              工位 A
            </text>
            <rect x="206" y="114" width="54" height="20" rx="10" className="bp-chip" />
            <text x="233" y="124" className="bp-text-xs">
              工位 B
            </text>

            {/* 中间活动通道 */}
            <rect x="82" y="146" width="232" height="44" rx="7" className="bp-zone-mint" />
            <path
              d="M98 168H298"
              className="bp-dash-olive"
              markerStart="url(#bp-arrow-olive)"
              markerEnd="url(#bp-arrow-olive)"
            />
            <rect x="128" y="156" width="140" height="24" rx="4" className="bp-surface-pill" />
            <text x="198" y="168" className="bp-text-xs bp-accent bp-bold">
              退椅与错身优先通道
            </text>

            {/* 左墙垂直收纳 */}
            <rect x="30" y="156" width="42" height="140" rx="6" className="bp-zone-soft" />
            <text x="51" y="206" className="bp-text-xs bp-bold">
              格
            </text>
            <text x="51" y="224" className="bp-text-xs bp-bold">
              子
            </text>
            <text x="51" y="242" className="bp-text-xs bp-bold">
              柜
            </text>
            <text x="51" y="264" className="bp-text-xs bp-muted">
              滚轮
            </text>

            {/* 后墙沙发休息角 */}
            <rect x="82" y="206" width="218" height="88" rx="8" className="bp-zone-clay" />
            <text x="191" y="236" className="bp-text-md bp-bold">
              沙发休息角（可展开）
            </text>
            <text x="191" y="258" className="bp-text-xs bp-muted">
              平时阅读放松 · 偶尔展开兼作客卧
            </text>
            <text x="191" y="277" className="bp-text-xs bp-accent">
              紧邻设备区 → 按「安静休息」控噪
            </text>

            {/* 右侧设备位与包络 */}
            <rect x="324" y="64" width="104" height="162" rx="8" className="bp-zone-dashed" />
            <text x="376" y="92" className="bp-text-sm bp-bold">
              右侧设备区
            </text>
            <text x="376" y="114" className="bp-text-xs bp-muted">
              半开放家具柜
            </text>
            <text x="376" y="132" className="bp-text-xs bp-muted">
              + 机架 90° 侧放
            </text>
            <line x1="338" y1="148" x2="414" y2="148" className="bp-sep" />
            <text x="376" y="168" className="bp-text-xs bp-muted">
              留完整使用包络：
            </text>
            <text x="376" y="186" className="bp-text-xs bp-muted">
              入口 · 弯线 · 清灰
            </text>
            <text x="376" y="204" className="bp-text-xs bp-brass bp-bold">
              散热与维护可达
            </text>

            {/* 散热避开沙发箭头 */}
            <path
              d="M366 64C366 53 388 53 406 53"
              className="bp-line-brass"
              markerEnd="url(#bp-arrow-brass)"
            />
            <text x="386" y="42" className="bp-text-xs bp-brass">
              出风避开沙发
            </text>

            {/* 门口与开门弧线 */}
            <path d="M352 310A44 44 0 0 1 396 266V310" className="bp-door-arc" />
            <text x="378" y="294" className="bp-text-xs bp-muted">
              房门余量
            </text>
          </svg>
        </div>
      </figure>

      <figure className="share-blueprint-card">
        <figcaption className="share-blueprint-head">
          <span className="share-blueprint-kicker">思路图 02</span>
          <h3>升降桌「动 / 静分层」走线思路</h3>
        </figcaption>
        <div
          className="share-blueprint-canvas"
          tabIndex={0}
          role="region"
          aria-label="升降桌动静分层走线画布"
        >
          <svg
            viewBox="0 0 460 328"
            role="img"
            aria-label="升降桌动静分层走线思路图：上层随桌移动闭环包含显示器、音箱与桌底插排理线架；中间虚线为升降活动边界，由弹簧总电源线和预留余量信号线跨越；下层为墙面插座、预埋网口和固定设备端；底部对比主机随桌、落地、旁置三条路线"
          >
            <defs>
              <marker
                id="bp2-arrow-ink"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M1 1.5L8.5 5L1 8.5" className="bp-marker-ink" />
              </marker>
              <marker
                id="bp2-arrow-olive"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M1 1.5L8.5 5L1 8.5" className="bp-marker-olive" />
              </marker>
            </defs>

            {/* 上层：随桌移动层 */}
            <rect x="18" y="16" width="424" height="106" rx="9" className="bp-zone-sun" />
            <text x="34" y="38" className="bp-text-sm bp-bold bp-left">
              随桌移动层（桌底内部闭环，升降不相互拉扯）
            </text>
            <rect x="34" y="50" width="112" height="54" rx="6" className="bp-node" />
            <text x="90" y="72" className="bp-text-sm bp-bold">
              桌面外设
            </text>
            <text x="90" y="91" className="bp-text-xs bp-muted">
              显示器 · 音箱
            </text>

            <path d="M150 77H178" className="bp-line-ink" markerEnd="url(#bp2-arrow-ink)" />

            <rect x="184" y="50" width="240" height="54" rx="6" className="bp-node" />
            <text x="304" y="72" className="bp-text-sm bp-bold">
              桌底 8 位插排 ＋ 100 cm 理线架
            </text>
            <text x="304" y="91" className="bp-text-xs bp-muted">
              收纳电源适配器与冗余线束
            </text>

            {/* 升降活动边界 */}
            <line x1="18" y1="158" x2="442" y2="158" className="bp-dash-brass" />
            <rect x="134" y="146" width="192" height="24" rx="4" className="bp-surface-pill" />
            <text x="230" y="158" className="bp-text-xs bp-brass bp-bold">
              ↕ 升降活动边界（须核全行程）
            </text>

            {/* 弹簧电源线与跨界信号线 */}
            <path
              d="M96 122C86 134 106 144 96 156C86 168 106 178 96 192"
              className="bp-line-olive"
              markerEnd="url(#bp2-arrow-olive)"
            />
            <rect x="18" y="128" width="84" height="18" rx="4" className="bp-surface-pill" />
            <text x="60" y="137" className="bp-text-xs bp-accent bp-bold">
              弹簧总电源线
            </text>

            <path d="M364 122V192" className="bp-dash-olive" markerEnd="url(#bp2-arrow-olive)" />
            <rect x="334" y="128" width="108" height="18" rx="4" className="bp-surface-pill" />
            <text x="388" y="137" className="bp-text-xs bp-accent bp-bold">
              跨界信号线／网线
            </text>

            {/* 下层：固定端 */}
            <rect x="18" y="196" width="424" height="56" rx="9" className="bp-zone-soft" />
            <text x="34" y="216" className="bp-text-xs bp-muted bp-left">
              固定端（墙面与地面）
            </text>
            <rect x="34" y="222" width="144" height="22" rx="4" className="bp-chip" />
            <text x="106" y="233" className="bp-text-xs">
              墙面供电插座
            </text>
            <rect x="192" y="222" width="108" height="22" rx="4" className="bp-chip" />
            <text x="246" y="233" className="bp-text-xs">
              预埋弱电口
            </text>
            <rect x="314" y="222" width="112" height="22" rx="4" className="bp-chip" />
            <text x="370" y="233" className="bp-text-xs">
              落地主机／柜
            </text>

            {/* 底部三条主机路线速览 */}
            <rect x="18" y="266" width="134" height="46" rx="6" className="bp-node" />
            <text x="85" y="284" className="bp-text-xs bp-bold">
              主机随桌
            </text>
            <text x="85" y="301" className="bp-text-xs bp-muted">
              活动线少 · 核承重
            </text>

            <rect x="163" y="266" width="134" height="46" rx="6" className="bp-node" />
            <text x="230" y="284" className="bp-text-xs bp-bold">
              主机落地
            </text>
            <text x="230" y="301" className="bp-text-xs bp-muted">
              维护顺手 · 量线长
            </text>

            <rect x="308" y="266" width="134" height="46" rx="6" className="bp-node" />
            <text x="375" y="284" className="bp-text-xs bp-bold">
              柜顶旁置
            </text>
            <text x="375" y="301" className="bp-text-xs bp-muted">
              折中路线 · 看复尺
            </text>
          </svg>
        </div>
      </figure>
    </div>
  )
}

function SmartHomeBlueprint() {
  return (
    <figure className="share-blueprint-card">
      <figcaption className="share-blueprint-head">
        <span className="share-blueprint-kicker">核心架构图</span>
        <h3>三时刻入口分工与断网兜底思路</h3>
      </figcaption>
      <div
        className="share-blueprint-canvas share-blueprint-wide"
        tabIndex={0}
        role="region"
        aria-label="家庭智能化三时刻架构画布"
      >
        <svg
          viewBox="0 0 920 338"
          role="img"
          aria-label="家庭智能化核心架构图：左侧为回家、日常经过、睡前三个高频时刻；中间为实体按键主兜底、语音与传感联动省步骤、按需中控且保留原生空调线控三层分工；右侧为接线前五项底盒核对与断外网局域网演练两道底线"
        >
          <defs>
            <marker
              id="sh-arrow-ink"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M1 1.5L8.5 5L1 8.5" className="bp-marker-ink" />
            </marker>
            <marker
              id="sh-arrow-olive"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M1 1.5L8.5 5L1 8.5" className="bp-marker-olive" />
            </marker>
          </defs>

          {/* 列标题 */}
          <text x="115" y="24" className="bp-text-xs bp-muted bp-bold">
            ① 从日常高频动作出发
          </text>
          <text x="450" y="24" className="bp-text-xs bp-muted bp-bold">
            ② 三类入口各司其职（不把所有控制塞进一处）
          </text>
          <text x="785" y="24" className="bp-text-xs bp-muted bp-bold">
            ③ 落地前守住两道底线
          </text>

          {/* 左列：三时刻 */}
          <rect x="20" y="42" width="190" height="72" rx="8" className="bp-node" />
          <text x="38" y="68" className="bp-text-sm bp-bold bp-left">
            01 · 回家
          </text>
          <text x="38" y="92" className="bp-text-xs bp-muted bp-left">
            拎满东西进门，顺手就有光
          </text>

          <rect x="20" y="132" width="190" height="72" rx="8" className="bp-node" />
          <text x="38" y="158" className="bp-text-sm bp-bold bp-left">
            02 · 日常经过
          </text>
          <text x="38" y="182" className="bp-text-xs bp-muted bp-left">
            客餐走廊穿行，少折返找开关
          </text>

          <rect x="20" y="222" width="190" height="72" rx="8" className="bp-zone-mint" />
          <text x="38" y="248" className="bp-text-sm bp-bold bp-left">
            03 · 睡前
          </text>
          <text x="38" y="272" className="bp-text-xs bp-muted bp-left">
            躺下后一键或一句话全关
          </text>

          {/* 左到中连线 */}
          <path d="M210 78H288" className="bp-line-ink" markerEnd="url(#sh-arrow-ink)" />
          <path
            d="M210 168C246 168 246 92 288 92"
            className="bp-line-ink"
            markerEnd="url(#sh-arrow-ink)"
          />
          <path d="M210 168H288" className="bp-dash-olive" markerEnd="url(#sh-arrow-olive)" />
          <path
            d="M210 258C248 258 248 186 288 186"
            className="bp-dash-olive"
            markerEnd="url(#sh-arrow-olive)"
          />
          <path
            d="M210 78C250 78 250 156 288 156"
            className="bp-dash-olive"
            markerEnd="url(#sh-arrow-olive)"
          />

          {/* 中列：三层入口 */}
          <rect x="294" y="42" width="312" height="78" rx="9" className="bp-zone-sun" />
          <text x="314" y="68" className="bp-text-md bp-bold bp-left">
            实体按键 · 主兜底与盲操作
          </text>
          <text x="314" y="90" className="bp-text-xs bp-muted bp-left">
            入户 / 走廊高频位保留手感清晰的物理键
          </text>
          <rect x="492" y="51" width="100" height="22" rx="4" className="bp-surface-pill" />
          <text x="542" y="62" className="bp-text-xs bp-accent bp-bold">
            目标：断网可用
          </text>

          <rect x="294" y="136" width="312" height="74" rx="9" className="bp-zone-mint" />
          <text x="314" y="162" className="bp-text-md bp-bold bp-left">
            语音 ＋ 门锁／传感联动 · 省步骤
          </text>
          <text x="314" y="185" className="bp-text-xs bp-muted bp-left">
            双手没空或躺下时锦上添花，不替代实体键可靠性
          </text>

          <rect x="294" y="226" width="312" height="68" rx="9" className="bp-zone-dashed" />
          <text x="314" y="250" className="bp-text-sm bp-bold bp-left">
            按需中控 · 集中查看（延后备选）
          </text>
          <text x="314" y="274" className="bp-text-xs bp-brass bp-bold bp-left">
            原则：保留原生空调线控，不强替未知协议设备
          </text>

          {/* 中到右连线 */}
          <path d="M606 81H666" className="bp-line-ink" markerEnd="url(#sh-arrow-ink)" />
          <path
            d="M606 173C636 173 636 232 666 232"
            className="bp-dash-olive"
            markerEnd="url(#sh-arrow-olive)"
          />

          {/* 右列：两道底线 */}
          <rect x="672" y="42" width="228" height="128" rx="9" className="bp-node" />
          <text x="690" y="68" className="bp-text-sm bp-bold bp-left">
            接线前五项底盒核对
          </text>
          <text x="690" y="92" className="bp-text-xs bp-muted bp-left">
            1. 逐盒核实同回路零线预留
          </text>
          <text x="690" y="111" className="bp-text-xs bp-muted bp-left">
            2. 两处可控厘清主副防打架
          </text>
          <text x="690" y="130" className="bp-text-xs bp-muted bp-left">
            3. 单路额定负载 ≠ 电商总电流
          </text>
          <text x="690" y="149" className="bp-text-xs bp-muted bp-left">
            4. 底盒深度与智能灯防断电模式
          </text>

          <rect x="672" y="186" width="228" height="108" rx="9" className="bp-zone-clay" />
          <text x="690" y="212" className="bp-text-sm bp-bold bp-left">
            把断外网当必测场景
          </text>
          <text x="690" y="236" className="bp-text-xs bp-muted bp-left">
            拔外网、留局域网逐项验证：
          </text>
          <text x="690" y="256" className="bp-text-xs bp-muted bp-left">
            物理键 → 本地联动 → 复网重连
          </text>
          <text x="690" y="278" className="bp-text-xs bp-accent bp-bold bp-left">
            先小规模试点，稳了再铺开
          </text>

          {/* 底部图例 */}
          <line x1="294" y1="318" x2="328" y2="318" className="bp-line-ink" />
          <text x="336" y="319" className="bp-text-xs bp-muted bp-left">
            核心兜底路径
          </text>
          <line x1="444" y1="318" x2="478" y2="318" className="bp-dash-olive" />
          <text x="486" y="319" className="bp-text-xs bp-muted bp-left">
            省步骤增强路径（语音 / 联动）
          </text>
        </svg>
      </div>
    </figure>
  )
}

function NetworkBlueprint() {
  return (
    <div className="share-blueprint-stack">
      <figure className="share-blueprint-card">
        <figcaption className="share-blueprint-head">
          <span className="share-blueprint-kicker">思路图 01</span>
          <h3>有线 Mesh 骨架与分阶段扩展拓扑</h3>
        </figcaption>
        <div
          className="share-blueprint-canvas share-blueprint-wide"
          tabIndex={0}
          role="region"
          aria-label="有线 Mesh 骨架与扩展拓扑画布"
        >
          <svg
            viewBox="0 0 920 352"
            role="img"
            aria-label="家庭网络有线 Mesh 与扩展思路图：顶层弱电汇聚区由入户光猫接全 2.5G 有线主路由；向下经有线回程连接公共区主力无线节点和工作区复用节点，以及预留扩展点位；工作区预留未来接入高速交换机直连 NAS 和电脑的演进路径；底部标注电视墙独立空管藏线与避免二层环路原则"
          >
            <defs>
              <marker
                id="nw-arrow-olive"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M1 1.5L8.5 5L1 8.5" className="bp-marker-olive" />
              </marker>
              <marker
                id="nw-arrow-brass"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M1 1.5L8.5 5L1 8.5" className="bp-marker-brass" />
              </marker>
            </defs>

            {/* 顶层：弱电汇聚区 */}
            <rect x="242" y="14" width="436" height="82" rx="10" className="bp-zone-dashed" />
            <text x="260" y="34" className="bp-text-xs bp-muted bp-bold bp-left">
              弱电箱（汇聚中心）
            </text>
            <rect x="262" y="44" width="136" height="40" rx="7" className="bp-node" />
            <text x="330" y="64" className="bp-text-sm bp-bold">
              入户光猫
            </text>
            <path d="M398 64H442" className="bp-line-olive" markerEnd="url(#nw-arrow-olive)" />
            <rect x="448" y="42" width="210" height="44" rx="7" className="bp-zone-sun" />
            <text x="553" y="64" className="bp-text-sm bp-bold">
              全 2.5G 有线主路由
            </text>

            {/* 主干汇聚线 */}
            <path d="M553 86V116" className="bp-line-olive" />
            <path d="M150 116H782" className="bp-line-olive" />
            <path d="M150 116V150" className="bp-line-olive" markerEnd="url(#nw-arrow-olive)" />
            <path d="M462 116V150" className="bp-line-olive" markerEnd="url(#nw-arrow-olive)" />
            <path d="M782 116V150" className="bp-dash-brass" markerEnd="url(#nw-arrow-brass)" />

            <rect x="258" y="104" width="112" height="22" rx="4" className="bp-surface-pill" />
            <text x="314" y="115" className="bp-text-xs bp-accent bp-bold">
              墙内有线回程
            </text>
            <rect x="614" y="104" width="106" height="22" rx="4" className="bp-surface-pill" />
            <text x="667" y="115" className="bp-text-xs bp-brass bp-bold">
              预埋按需扩展
            </text>

            {/* 左区：公共覆盖区 */}
            <rect x="22" y="156" width="256" height="154" rx="10" className="bp-zone-mint" />
            <text x="38" y="177" className="bp-text-xs bp-accent bp-bold bp-left">
              公共覆盖区（已在用）
            </text>
            <rect x="40" y="188" width="220" height="44" rx="7" className="bp-node" />
            <text x="150" y="207" className="bp-text-sm bp-bold">
              主力有线 Mesh 节点
            </text>
            <text x="150" y="224" className="bp-text-xs bp-muted">
              覆盖客餐厅 · 无线服务终端
            </text>
            <rect x="40" y="246" width="220" height="48" rx="7" className="bp-zone-soft" />
            <text x="150" y="266" className="bp-text-xs bp-bold">
              电视墙独立空管藏线
            </text>
            <text x="150" y="284" className="bp-text-xs bp-muted">
              电源线 ＋ HDMI 单独穿管，不混弱电
            </text>

            {/* 中区：工作与存储区（分阶段演进） */}
            <rect x="302" y="156" width="332" height="154" rx="10" className="bp-zone-soft" />
            <text x="318" y="177" className="bp-text-xs bp-muted bp-bold bp-left">
              工作与存储区（先复用，后按需升级）
            </text>
            <rect x="318" y="188" width="136" height="44" rx="7" className="bp-node" />
            <text x="386" y="207" className="bp-text-xs bp-bold">
              当前：旧路由节点
            </text>
            <text x="386" y="223" className="bp-text-xs bp-muted">
              有线回程补强覆盖
            </text>

            <path d="M454 210H480" className="bp-dash-brass" markerEnd="url(#nw-arrow-brass)" />

            <rect x="486" y="186" width="134" height="110" rx="7" className="bp-zone-dashed" />
            <text x="553" y="204" className="bp-text-xs bp-brass bp-bold">
              未来扩展：高速域
            </text>
            <rect x="498" y="212" width="110" height="24" rx="5" className="bp-node" />
            <text x="553" y="224" className="bp-text-xs bp-bold">
              2.5G 交换机
            </text>
            <rect x="498" y="244" width="52" height="22" rx="4" className="bp-chip" />
            <text x="524" y="255" className="bp-text-xs">
              NAS
            </text>
            <rect x="556" y="244" width="52" height="22" rx="4" className="bp-chip" />
            <text x="582" y="255" className="bp-text-xs">
              主力 PC
            </text>
            <text x="553" y="284" className="bp-text-xs bp-muted">
              旧路由退作 Wi-Fi 支线
            </text>

            <text x="386" y="264" className="bp-text-xs bp-muted">
              重要照片另留独立副本
            </text>
            <text x="386" y="282" className="bp-text-xs bp-muted">
              RAID ≠ 备份 · 静音优先
            </text>

            {/* 右区：预留扩展位 */}
            <rect x="658" y="156" width="240" height="154" rx="10" className="bp-zone-dashed" />
            <text x="674" y="177" className="bp-text-xs bp-brass bp-bold bp-left">
              预留点位与 PoE 边界
            </text>
            <rect x="676" y="190" width="204" height="40" rx="7" className="bp-node" />
            <text x="778" y="210" className="bp-text-sm bp-bold">
              预埋点位（覆盖够用暂不加）
            </text>
            <text x="676" y="252" className="bp-text-xs bp-muted bp-left">
              PoE 管供电，2.5G 管速率：
            </text>
            <text x="676" y="272" className="bp-text-xs bp-muted bp-left">
              单点需要时补标准 PoE 注入器，
            </text>
            <text x="676" y="292" className="bp-text-xs bp-accent bp-bold bp-left">
              不提前降级主路由 2.5G 潜力
            </text>

            {/* 底部原则条 */}
            <text x="460" y="336" className="bp-text-xs bp-muted">
              原则：多条预埋网线日常保持清晰树形拓扑，不随手把备用直连线插满，避免形成二层环路
            </text>
          </svg>
        </div>
      </figure>

      <figure className="share-blueprint-card">
        <figcaption className="share-blueprint-head">
          <span className="share-blueprint-kicker">思路图 02</span>
          <h3>4K 影音瓶颈排查标尺（同片源实测法）</h3>
        </figcaption>
        <div
          className="share-blueprint-canvas share-blueprint-wide"
          tabIndex={0}
          role="region"
          aria-label="4K 影音瓶颈排查标尺画布"
        >
          <svg
            viewBox="0 0 920 176"
            role="img"
            aria-label="4K 影音码率与百兆网口上限对比标尺图：以 100Mbps 为红线，40GB 两小时片源约 44Mbps 留有余量，80GB 约 89Mbps 逼近上限易卡顿，120GB 约 133Mbps 超过百兆上限；下方提示用同一片源和播放器并断开另一接口做有线与 5GHz 对照"
          >
            {/* 标尺底板 */}
            <text x="24" y="26" className="bp-text-xs bp-muted bp-bold bp-left">
              按 2 小时影片估算全片平均码率 vs 百兆有线理论上限（12.5 MB/s，单口百兆不拖慢全屋）
            </text>

            {/* 行 1: 40GB */}
            <text x="24" y="72" className="bp-text-sm bp-bold bp-left">
              约 40 GB
            </text>
            <rect x="128" y="58" width="580" height="20" rx="5" className="bp-bar-track" />
            <rect x="128" y="58" width="176" height="20" rx="5" className="bp-bar-ok" />
            <text x="314" y="72" className="bp-text-xs bp-ok bp-bold bp-left">
              ≈ 44 Mbps · 留有余量
            </text>

            {/* 行 2: 80GB */}
            <text x="24" y="102" className="bp-text-sm bp-bold bp-left">
              约 80 GB
            </text>
            <rect x="128" y="88" width="580" height="20" rx="5" className="bp-bar-track" />
            <rect x="128" y="88" width="356" height="20" rx="5" className="bp-bar-warn" />
            <text x="720" y="102" className="bp-text-xs bp-warn bp-bold bp-left">
              ≈ 89 Mbps · 逼近上限易卡顿
            </text>

            {/* 行 3: 120GB */}
            <text x="24" y="132" className="bp-text-sm bp-bold bp-left">
              约 120 GB
            </text>
            <rect x="128" y="118" width="580" height="20" rx="5" className="bp-bar-track" />
            <rect x="128" y="118" width="532" height="20" rx="5" className="bp-bar-risk" />
            <text x="720" y="132" className="bp-text-xs bp-risk bp-bold bp-left">
              ≈ 133 Mbps · 超百兆上限
            </text>

            {/* 100Mbps 红线（置顶绘制，避免被柱条遮挡） */}
            <line x1="528" y1="54" x2="528" y2="140" className="bp-limit-line" />
            <rect x="462" y="34" width="132" height="20" rx="4" className="bp-badge-risk" />
            <text x="528" y="44" className="bp-text-xs bp-risk bp-bold">
              100 Mbps 理论上限
            </text>

            {/* 底部排查口诀 */}
            <rect x="24" y="148" width="872" height="24" rx="5" className="bp-zone-sun" />
            <text x="460" y="160" className="bp-text-xs bp-bold">
              排查方法：宽带测速 ≠ 端口协商 ≠ 本地吞吐 →
              用同一片源、同一播放器，明确断开另一接口对比有线与 5GHz，并确认未悄悄转码
            </text>
          </svg>
        </div>
      </figure>
    </div>
  )
}
