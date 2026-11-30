import { CircleXIcon, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useEffect } from 'react'

import { Input } from '@/components/ui'
import { useMenuFilterStore } from '@/stores'
import { useDebouncedInput } from '@/hooks'

export default function ProductNameSearch() {
  const { menuFilter, setMenuFilter } = useMenuFilterStore()
  const { t } = useTranslation('menu')

  const {
    inputValue,
    setInputValue,
    debouncedInputValue
  } = useDebouncedInput({
    defaultValue: menuFilter.productName || '',
    delay: 500
  })

  // Sau khi debounce xong thì mới lưu vào store
  useEffect(() => {
    setMenuFilter(prev => ({
      ...prev,
      productName: debouncedInputValue || undefined
    }))
  }, [debouncedInputValue, setMenuFilter])

  return (
    <div className="relative w-full">
      <Search className="absolute left-3.5 top-1/2 w-4 h-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input
        type="search"
        aria-label={t('menu.searchProduct')}
        placeholder={t('menu.searchProduct')}
        className="pr-10 pl-10 w-full h-11 rounded-full bg-white dark:bg-transparent [&::-webkit-search-cancel-button]:hidden"
        value={inputValue}
        onChange={(e) => setInputValue(e.target.value)}
      />
      {inputValue && (
        <button
          type="button"
          aria-label={t('menu.clearSearch')}
          onClick={() => setInputValue('')}
          className="flex absolute right-1 top-1/2 justify-center items-center w-9 h-9 rounded-full -translate-y-1/2 text-muted-foreground hover:text-primary"
        >
          <CircleXIcon className="w-4 h-4" />
        </button>
      )}
    </div>
  )
}
