const path = require('path')

// Autolink the library from the parent folder itself rather than through the
// node_modules link, so that the native builds compile the source being edited.
module.exports = {
  dependencies: {
    '@fluxlabs/react-native-nitro-app-icon-changer': {
      root: path.join(__dirname, '..'),
    },
  },
}
