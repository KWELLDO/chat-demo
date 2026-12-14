import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from '@rspack/cli'
import { rspack, type Configuration } from '@rspack/core'

const dev = process.env.NODE_ENV !== 'production'
const targets = ['chrome >= 105', 'edge >= 105', 'safari >= 16', 'firefox >= 110']
const root = path.dirname(fileURLToPath(import.meta.url))
const pkg = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8')
) as { version: string; androidVersionCode: number }
const version = pkg.version
const androidVersionCode = pkg.androidVersionCode

const cssLoader = {
  loader: 'builtin:lightningcss-loader',
  options: { targets },
}

/** 代理仅允许转发到本地/内网地址，防止 dev server 成为开放代理 */
const isPrivateTarget = (value: string): boolean => {
  try {
    const { protocol, hostname } = new URL(value)
    if (protocol !== 'http:' && protocol !== 'https:') {
      return false
    }
    return (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '::1' ||
      hostname === '[::1]' ||
      hostname.startsWith('192.168.') ||
      hostname.startsWith('10.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(hostname)
    )
  } catch {
    return false
  }
}

type ConfigOptions = {
  /** 公开 API 的地址，注入为 __API_ORIGIN__ */
  apiOrigin?: string
  /** 开发服务器配置，支持本地接口代理 */
  devServer?: Configuration['devServer']
}

/** 创建构建配置，支持自定义 API 地址和开发服务器选项 */
export const createConfig = ({
  apiOrigin = 'https://api.deepseek.com',
  devServer,
}: ConfigOptions = {}): Configuration => ({
  mode: dev ? 'development' : 'production',
  entry: './src/main.tsx',
  output: {
    path: path.resolve(root, 'dist'),
    // 运行时按当前脚本地址推导资源路径，file:// 下异步 chunk、字体都按相对位置加载
    publicPath: 'auto',
    filename: 'static/js/[name].[contenthash:8].js',
    chunkFilename: 'static/js/async/[name].[contenthash:8].js',
    cssFilename: 'static/css/[name].[contenthash:8].css',
    cssChunkFilename: 'static/css/async/[name].[contenthash:8].css',
    assetModuleFilename: 'static/media/[name].[contenthash:8][ext]',
    clean: true,
  },
  devtool: dev ? 'cheap-module-source-map' : false,
  // 开发模式预编译异步模块，保持首次加载代码高亮和公式时的页面状态
  lazyCompilation: false,
  resolve: {
    extensions: ['.tsx', '.ts', '.js'],
    // 将 .js 导入路径解析到同名 .ts、.tsx 或 .js 文件
    extensionAlias: { '.js': ['.ts', '.tsx', '.js'] },
  },
  module: {
    // CSS Modules 使用默认导出：`import styles from './x.module.css'`
    parser: { 'css/module': { namedExports: false } },
    generator: { 'css/module': { localIdentName: '[local]-[hash:6]' } },
    rules: [
      { test: /\.module\.css$/, type: 'css/module', use: [cssLoader] },
      { test: /\.css$/, exclude: /\.module\.css$/, type: 'css', use: [cssLoader] },
      {
        // Excalidraw 的 ESM 产物使用无扩展名的依赖子路径（roughjs/bin/rough 等）。
        test: /\.m?js$/,
        include: /[\\/]node_modules[\\/]/,
        resolve: { fullySpecified: false },
      },
      {
        test: /\.(j|t)sx?$/,
        exclude: /[\\/]node_modules[\\/]/,
        loader: 'builtin:swc-loader',
        options: {
          jsc: {
            parser: { syntax: 'typescript', tsx: true },
            transform: { react: { runtime: 'automatic', development: dev } },
            externalHelpers: true,
          },
          env: { targets },
        },
        type: 'javascript/auto',
      },
      { test: /\.(woff2?|ttf)$/, type: 'asset/resource' },
    ],
  },
  plugins: [
    // 经典 defer 脚本支持 file:// 页面的资源加载
    new rspack.HtmlRspackPlugin({
      template: './src/index.html',
      scriptLoading: 'defer',
      meta: {
        'application-version': version,
        // 与 AndroidManifest.xml 的 versionCode 保持一致，设置里用于识别安装包
        'application-build': String(androidVersionCode),
      },
    }),
    new rspack.DefinePlugin({
      __API_ORIGIN__: JSON.stringify(apiOrigin),
      __DEV__: JSON.stringify(dev),
    }),
    new rspack.CopyRspackPlugin({
      patterns: [{ from: path.resolve(root, 'LICENSE'), to: 'LICENSE', toType: 'file', noErrorOnMissing: true }],
    }),
  ],
  performance: { hints: false },
  devServer: {
    port: 8090,
    // 本地服务代理：浏览器跨域请求会被 CORS 拦截（magpie 等本地服务不处理 OPTIONS 预检），
    // 通过同源代理绕过。app 在开发模式下自动将本地地址的请求改走 /gateway，用户无需感知。
    // router 从 X-Proxy-Target 头动态读取目标，仅允许本地/内网地址。
    proxy: [
      {
        context: ['/gateway'],
        router: (req: { headers: Record<string, string | string[] | undefined> }) => {
          const target = req.headers['x-proxy-target']
          if (typeof target === 'string' && isPrivateTarget(target)) {
            return target
          }
          return process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:3425'
        },
        pathRewrite: { '^/gateway': '' },
        changeOrigin: true,
      },
    ],
    ...devServer,
  },
})

// eslint-disable-next-line import/no-default-export
export default defineConfig(createConfig())
