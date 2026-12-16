import { defineConfig } from '@tarojs/cli'

export default defineConfig({
  projectName: 'shuiqu-battle-demo',
  date: '2026-12-15',
  designWidth: 750,
  deviceRatio: {
    640: 2.34 / 2,
    750: 2,
    828: 1.81 / 2
  },
  sourceRoot: 'src',
  outputRoot: `dist/${process.env.TARO_ENV}`,
  plugins: [
    '@tarojs/plugin-framework-react',
    '@tarojs/plugin-platform-weapp',
    '@tarojs/plugin-platform-h5'
  ],
  defineConstants: {},
  framework: 'react',
  compiler: 'webpack5',
  cache: {
    enable: false
  },
  mini: {
    postcss: {
      pxtransform: {
        enable: true,
        config: {}
      },
      url: {
        enable: true,
        config: {
          limit: 1024
        }
      },
      cssModules: {
        enable: false
      }
    }
  },
  h5: {
    // 生产构建用相对路径，便于直接双击打开 dist/h5/index.html；
    // 开发服务器必须用绝对路径，否则 webpack-dev-middleware 无法在 /xxx.js 提供资源
    publicPath: process.env.NODE_ENV === 'production' ? './' : '/',
    staticDirectory: 'static',
    router: {
      mode: 'hash'
    },
    esnextModules: [],
    postcss: {
      autoprefixer: {
        enable: true
      },
      cssModules: {
        enable: false
      }
    },
    devServer: {
      host: '127.0.0.1',
      port: 10086
    }
  }
})
