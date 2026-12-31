export default {
  async rewrites() {
    const base = process.env.SLEEP_API_URL || 'http://127.0.0.1:8000'
    return [{ source: '/api/:path*', destination: base + '/api/:path*' }]
  }
}
