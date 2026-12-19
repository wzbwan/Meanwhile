const backend = process.env.API_PORT || '8121'
export default {
  devIndicators: false,
  async rewrites() {
    return [{ source: '/api/:path*', destination: 'http://127.0.0.1:' + backend + '/:path*' }]
  },
}
