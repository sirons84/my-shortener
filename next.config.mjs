/** @type {import('next').NextConfig} */
const nextConfig = {
  // 외솔 드롭 사용 안내 — public/drop-guide.html 을 /drop/guide 주소로 보여준다
  async rewrites() {
    return [
      { source: '/drop/guide', destination: '/drop-guide.html' },
      // 외솔 DB 사용 안내 — public/db-guide.html 을 /db/guide 주소로
      { source: '/db/guide', destination: '/db-guide.html' },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
      // 눈길 읽기 한 방에만 같은 출처로 카메라를 연다. 뒤에 적은 규칙이 앞의 값을 덮는다.
      // (미들웨어에서도 같은 값을 붙이지만, 배포 환경에서 어느 쪽이 이기든 같게 하려고 여기에도 둔다.)
      ...['/baeumteo/gaze', '/배움터/눈길읽기', encodeURI('/배움터/눈길읽기')].map((source) => ({
        source,
        headers: [{ key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' }],
      })),
    ];
  },
};

export default nextConfig;
