import { searchTerms } from '../index'

if (searchTerms('  ＡＰＩ api\tData  ').join(',') !== 'api,data')
  throw Error('Expected unique search terms')
if (searchTerms('   ').length) throw Error('Expected no terms for blank input')
