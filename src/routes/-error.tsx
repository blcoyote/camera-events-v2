import { useRouter } from '@tanstack/react-router'
import type { ErrorComponentProps } from '@tanstack/react-router'
import { m } from '#/paraglide/messages.js'
import { Button } from '#/features/shared/components/ui/button'

export function RouteError({ reset }: ErrorComponentProps) {
  const router = useRouter()

  return (
    <main id="main-content" className="page-wrap px-4 py-6 sm:py-12">
      <section className="glass rise-in rounded-card px-6 py-10 text-center sm:px-10 sm:py-14">
        <h1 className="mb-5 text-3xl font-semibold tracking-tight leading-display text-foreground sm:text-4xl">
          {m.route_error_title()}
        </h1>
        <p className="mx-auto mb-8 max-w-md text-base text-fg-2 sm:text-lg">
          {m.route_error_body()}
        </p>
        <Button
          onClick={() => {
            reset()
            void router.invalidate()
          }}
        >
          {m.route_error_retry()}
        </Button>
      </section>
    </main>
  )
}
