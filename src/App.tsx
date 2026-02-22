import { useCallback, useRef, useState } from 'react'
import CameraControl from './components/CameraControl'
import MetaHumanPresets from './components/MetaHumanPresets'
import PostProcessing from './components/PostProcessing'
import TTSControl from './components/TTSControl'
import SceneBuilder from './components/SceneBuilder'
import EmotionControl from './components/EmotionControl'
import AnimationControl from './components/AnimationControl'

function App() {
  const [lines, setLines] = useState<string[]>([])
  const boxRef = useRef<HTMLDivElement>(null)

  const handleCommand = useCallback((cmd: string) => {
    setLines(prev => [...prev, cmd])
    requestAnimationFrame(() => {
      if (boxRef.current) boxRef.current.scrollTop = boxRef.current.scrollHeight
    })
  }, [])

  return (
    <>
      <h1>Embody UI</h1>

      <div className="output-box" ref={boxRef}>
        {lines.length === 0 && <span className="placeholder">Commands will appear here...</span>}
        {lines.map((line, i) => (
          <div key={i}>{line}</div>
        ))}
      </div>

      <div className="sections">
        <CameraControl onCommand={handleCommand} />
        <MetaHumanPresets onCommand={handleCommand} />
        <PostProcessing onCommand={handleCommand} />
        <EmotionControl onCommand={handleCommand} />
        <AnimationControl onCommand={handleCommand} />
        <TTSControl onCommand={handleCommand} />
        <SceneBuilder onCommand={handleCommand} />
      </div>
    </>
  )
}

export default App
