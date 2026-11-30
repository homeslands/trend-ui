import { useParams } from 'react-router-dom'

import { MenuDetailView } from './menu-detail-view'

export default function MenuDetailManagementPage() {
  const { slug } = useParams()

  return <MenuDetailView query={{ slug: slug as string }} variant="manage" />
}
