// Explicit route for admin transaction actions.
// Delegate to the shared handler so authentication and validation stay centralized.
module.exports = require('../../[...path].js');
