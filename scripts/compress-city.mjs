/*
 * Ville du jeu compressée à partir de la source models-src/mboa-wsp.glb (non compressée, lue par les
 * scripts Python et Blender) : images WebP (city_webp.py), puis géométrie Meshopt sans quantification.
 * Les sommets restent en float32 : main.ts fusionne les maillages et dessine des contours qui
 * supposent des nœuds à l'échelle d'origine (la quantification y ajoute une grande échelle).
 * Usage : node scripts/compress-city.mjs
 */
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions'
import { reorder } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'

const root = path.resolve(import.meta.dirname, '..')
const source = path.join(root, 'models-src/mboa-wsp.glb'), target = path.join(root, 'public/models/mboa-wsp.glb')
const webp = path.join(tmpdir(), 'mboa-wsp-webp.glb')
// Images de plus de 20 ko en WebP qualité 88 : rendu identique à l'œil, sol et façades compris.
execFileSync('python', ['-I', path.join(root, 'scripts/city_webp.py'), source, webp, '20000', '88'], { stdio: 'inherit' })
await MeshoptEncoder.ready; await MeshoptDecoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
const document = await io.read(webp)
await document.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }))
document.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE })
await io.write(target, document)
rmSync(webp)
// Décodeur servi avec le jeu (pas de CDN) : script classique qui définit MeshoptDecoder en global.
mkdirSync(path.join(root, 'public/vendor'), { recursive: true })
copyFileSync(path.join(root, 'node_modules/meshoptimizer/meshopt_decoder.cjs'), path.join(root, 'public/vendor/meshopt_decoder.js'))
console.log(`${(statSync(source).size / 1e6).toFixed(2)} Mo -> ${(statSync(target).size / 1e6).toFixed(2)} Mo`)
