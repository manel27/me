// Artwork for the invented entries. The real site has none of these pages.
import { readFileSync } from 'node:fs'
import type { APIRoute } from 'astro'
import { all, isSample } from '../../lib/library.ts'

export const getStaticPaths = () =>
  isSample ? all.filter((e) => e.cover).map((e) => ({ params: { slug: e.slug } })) : []
export const GET: APIRoute = ({ params }) =>
  new Response(readFileSync(`sample-data/covers/${params.slug}.svg`), {
    headers: { 'Content-Type': 'image/svg+xml' },
  })
