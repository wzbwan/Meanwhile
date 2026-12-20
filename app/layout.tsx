import './globals.css'
import './archive.css'
export const metadata = {
  title: '同时代 · Meanwhile',
  description: '转动地球，探索同一年不同地区的历史、人物与技术。',
}
export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  )
}
