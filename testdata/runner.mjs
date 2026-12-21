#!/usr/bin/env node
import { DEFAULT_REPO } from '../lib/git.mjs'
import { runTestdata } from '../lib/testdata.mjs'

const repo = process.argv[2] || process.env.NAT_REPO || DEFAULT_REPO
const result = runTestdata(repo)
process.stdout.write(JSON.stringify(result, null, 2) + '\n')
process.exit(result.ok ? 0 : 2)
