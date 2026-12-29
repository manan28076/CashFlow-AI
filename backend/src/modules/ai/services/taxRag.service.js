// Backwards-compatible entry points for the existing tax tool and ingestion command.
const core = require("../../knowledge/rag.core");
const {getRagService,TAX_DISCLAIMER} = require("../../knowledge/rag.service");
const path = require("node:path");
async function searchTaxKnowledge(query,options={}) {
  return getRagService().search(query,{...options,scope:"public",topic:"tax"});
}
async function ingestKnowledgeDirectory(dirPath) {
  return getRagService().ingestDirectory(dirPath||path.resolve(__dirname,"../../../../knowledge/in-tax"));
}
module.exports={TAX_DISCLAIMER,parseFrontMatter:core.parseFrontMatter,chunkText:core.chunkText,cosineSimilarity:core.cosineSimilarity,searchTaxKnowledge,ingestKnowledgeDirectory};
