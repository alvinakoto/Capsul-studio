import { NextResponse } from 'next/server'
import { contentDisposition } from '@/lib/pdf/common/filename'
import { genererFichePdf } from '@/lib/pdf/genererFiche'
import { createClient } from '@/lib/supabase/server'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const fiche = await genererFichePdf(await createClient(), id)
    if (!fiche) return NextResponse.json({ error: 'Projet introuvable' }, { status: 404 })

    return new NextResponse(new Uint8Array(fiche.pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': contentDisposition(fiche.nom),
        'Cache-Control': 'no-store',
      },
    })
  } catch (err) {
    console.error('PDF generation error:', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 })
  }
}
