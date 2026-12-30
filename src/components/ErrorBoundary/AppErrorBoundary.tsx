import { Component, type PropsWithChildren } from 'react'
import { ErrorPage } from '@/pages/ErrorPage/ErrorPage'
import { useAppErrorBoundaryLocation } from './AppErrorBoundary.module'
import { reportRenderError } from './reportRenderError'

type BoundaryProps = PropsWithChildren<{
  location: ReturnType<typeof useAppErrorBoundaryLocation>
}>
type BoundaryState = {
  hasError: boolean
  locationKey: string
  diagnosticId: string | null
}

class RenderErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = {
    hasError: false,
    locationKey: this.props.location.key,
    diagnosticId: null,
  }

  static getDerivedStateFromError(): Partial<BoundaryState> {
    return { hasError: true }
  }

  static getDerivedStateFromProps(
    { location }: BoundaryProps,
    state: BoundaryState,
  ): BoundaryState | null {
    if (location.key === state.locationKey) return null
    return { hasError: false, locationKey: location.key, diagnosticId: null }
  }

  override componentDidCatch(error: Error) {
    this.setState({
      diagnosticId: reportRenderError(this.props.location.pathname, error),
    })
  }

  override render() {
    if (this.state.hasError)
      return <ErrorPage diagnosticId={this.state.diagnosticId} />
    return this.props.children
  }
}

export function AppErrorBoundary({ children }: PropsWithChildren) {
  const location = useAppErrorBoundaryLocation()
  return (
    <RenderErrorBoundary location={location}>{children}</RenderErrorBoundary>
  )
}
