const { getDefaultConfig } = require('expo/metro-config')
const path = require('path')

const projectRoot = __dirname
const moduleRoot = path.resolve(projectRoot, '..')

const config = getDefaultConfig(projectRoot)

// The library is the parent folder, linked into node_modules by "file:..".
config.watchFolders = [moduleRoot]

config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(moduleRoot, 'node_modules'),
]

config.resolver.blockList = [
  // The link at node_modules/@fluxlabs/react-native-nitro-app-icon-changer
  // points at the parent folder, which holds this app: don't recurse into it.
  new RegExp(`${projectRoot}/node_modules/@fluxlabs/react-native-nitro-app-icon-changer/example/.*`),
  // One copy of react, react-native and Nitro: this app's.
  new RegExp(`${moduleRoot}/node_modules/react/.*`),
  new RegExp(`${moduleRoot}/node_modules/react-native/.*`),
  new RegExp(`${moduleRoot}/node_modules/react-native-nitro-modules/.*`),
]

config.resolver.extraNodeModules = {
  react: path.resolve(projectRoot, 'node_modules/react'),
  'react-native': path.resolve(projectRoot, 'node_modules/react-native'),
  'react-native-nitro-modules': path.resolve(projectRoot, 'node_modules/react-native-nitro-modules'),
}

module.exports = config
