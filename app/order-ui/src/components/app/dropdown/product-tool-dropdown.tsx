import { useState } from "react"
import { useTranslation } from "react-i18next"

import {
    Button,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui"
import { ExportAllProductsTemplateDialog, ExportProductImportTemplateDialog, ImportProductByTemplateDialog } from "../dialog"
import { ChevronDown, FileDown, FileSpreadsheet, FileUp } from "lucide-react"
import { useUserStore } from "@/stores"
import { canImportExportProducts } from "@/utils/create-product-wizard"

export default function ProductToolDropdown() {
    const { t } = useTranslation('product')
    const [importDialogOpen, setImportDialogOpen] = useState(false)
    const [exportAllDialogOpen, setExportAllDialogOpen] = useState(false)
    const [exportTemplateDialogOpen, setExportTemplateDialogOpen] = useState(false)
    // Nhập / xuất tất cả: khớp quyền BE (không có Super Admin). Tải file mẫu: mọi vai trò.
    const canImportExport = canImportExportProducts(useUserStore((s) => s.userInfo?.role?.name))

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                {/* Màn hẹp: chỉ biểu tượng + mũi tên, tên vẫn giữ qua aria-label */}
                <Button
                    variant="outline"
                    className="gap-1 px-2.5 sm:px-4"
                    aria-label={t('product.listExcelTools')}
                >
                    <FileSpreadsheet className="h-4 w-4 sm:hidden" aria-hidden />
                    <span className="hidden sm:inline">{t('product.listExcelTools')}</span>
                    <ChevronDown className="h-4 w-4" aria-hidden />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="min-w-64">
                <DropdownMenuLabel>
                    {t('product.tool')}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                    {canImportExport && (
                        <>
                            <DropdownMenuItem onSelect={() => setImportDialogOpen(true)}>
                                <div className="flex items-center gap-1">
                                    <FileUp className="icon" />
                                    {t('product.importProducts')}
                                </div>
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setExportAllDialogOpen(true)}>
                                <div className="flex items-center gap-1">
                                    <FileDown className="icon" />
                                    {t('product.exportAllProducts')}
                                </div>
                            </DropdownMenuItem>
                        </>
                    )}
                    <DropdownMenuItem onSelect={() => setExportTemplateDialogOpen(true)}>
                        <div className="flex items-center gap-1">
                            <FileDown className="icon" />
                            {t('product.exportProductImportTemplate')}
                        </div>
                    </DropdownMenuItem>
                </DropdownMenuGroup>
            </DropdownMenuContent>

            <ImportProductByTemplateDialog
                isOpen={importDialogOpen}
                onOpenChange={setImportDialogOpen}
            />
            <ExportAllProductsTemplateDialog
                isOpen={exportAllDialogOpen}
                onOpenChange={setExportAllDialogOpen}
            />
            <ExportProductImportTemplateDialog
                isOpen={exportTemplateDialogOpen}
                onOpenChange={setExportTemplateDialogOpen}
            />
        </DropdownMenu>
    )
}
