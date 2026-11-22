import { LocalMarketplaceRepository } from "./localMarketplace.js"
import { MySqlMarketplaceRepository } from "./mysqlMarketplace.js"
import { MySqlRelationalRepository } from "./mysqlRelationalMarketplace.js"

export function createRepository(config) {
  const directory = config.dataDirectory
  if (config.storage === "mysql-relational") {
    return new MySqlRelationalRepository({
      directory,
      connection: config.mysql,
    })
  }
  return config.storage === "mysql"
    ? new MySqlMarketplaceRepository({ directory, connection: config.mysql })
    : new LocalMarketplaceRepository({ directory })
}
