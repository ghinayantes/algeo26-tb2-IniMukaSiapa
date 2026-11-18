import SubjectDirectory from '../components/SubjectDirectory'
import { Reveal } from '../components/ui'
import { useSubjects } from '../hooks/useSubjects'

export default function Gallery() {
  const { subjects, error, reload, total } = useSubjects()

  return (
    <>
      <section className="page-head">
        <div className="container">
          <Reveal>
            <h1 className="headline">Semua wajah yang <em>dikenali</em></h1>
            <p className="lede">
              {subjects ? `Terdapat ${subjects.length} orang dengan ${total} foto. Pilih salah satu untuk melihat semua fotonya.` : 'Sedang memuat…'}
            </p>
          </Reveal>
        </div>
      </section>

      <section style={{ paddingBottom: 96 }}>
        <div className="container">
          <SubjectDirectory subjects={subjects} error={error} onRetry={reload} removable />
        </div>
      </section>
    </>
  )
}
