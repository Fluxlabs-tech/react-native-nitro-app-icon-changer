import path from 'node:path'

// Autolink the library from the parent folder itself rather than through the
// node_modules link, so that the native builds compile the source being edited.
// Expo's autolinking compiles this file to CommonJS, which gives it __dirname.
export default {
  dependencies: {
    '@fluxlabs/react-native-nitro-app-icon-changer': {
      root: path.join(__dirname, '..'),
    },
  },
}
