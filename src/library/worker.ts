import { parentPort, workerData } from 'node:worker_threads'
import { Catalog } from './catalog.js'

import type { HealthStatus, HealthReport } from '../shared/health.js'

export type Calls = {
  healthStatus(): HealthStatus
  scanHealth(): HealthStatus
  healthReport(enabled?: string[]): HealthReport
  dismissHealth(key: string, dismissed: boolean): void
} & Pick<Catalog, 'workspace' | 'backupLibraryId' | 'createLibraryBackup' | 'restoreLibraryBackup' | 'readingShelf' | 'setReadingStatus' | 'recordReadingOpen' | 'bookPage' | 'bookFilterOptions' | 'seriesOrder' | 'saveSeriesOrder' | 'bookDetails' | 'getPluginBookFields' | 'setPluginBookFields' | 'pluginBookInventory' | 'editBook' | 'editBooks' | 'createBook' | 'attachBookFile' | 'replaceBookFile' | 'importBooks' | 'resolveImportDuplicate' | 'discardImportDuplicates' | 'importDeviceBook' | 'importManagedBook' | 'deviceTrashFingerprints' | 'importFolder' | 'original' | 'cover' | 'setBookCover' | 'applyDownloadedCover' | 'readEpubChapter' | 'readEpubAtPercentage' | 'matchBooklaneProgress' | 'booklaneSyncInventory' | 'booklaneSyncLocation' | 'importBooklaneSyncEpub' | 'epubExportSource' | 'preparePdfConversion' | 'attachConvertedPdf' | 'setTheme' | 'setOfficialThemes' | 'themeResource' | 'trashPage' | 'mergeBooks' | 'moveBooksToTrash' | 'restoreBooks' | 'moveBookFormatsToTrash' | 'restoreBookFormats'>
type Request = { [Key in keyof Calls]: { id: number; method: Key; args: Parameters<Calls[Key]> } }[keyof Calls]

const port = parentPort
if (!port) throw new Error('Library worker requires a parent port.')
const catalog = Catalog.open(workerData as string).then(service => ({ service, health: service.createHealthService() }))
let imports = Promise.resolve()

port.on('message', async (request: Request) => {
  try {
    const { service, health } = await catalog
    let result: unknown
    switch (request.method) {
      case 'healthStatus': result = health.current(); break
      case 'scanHealth': result = health.start(); break
      case 'healthReport': result = health.results(...request.args); break
      case 'dismissHealth': result = health.dismiss(...request.args); break
      case 'deviceTrashFingerprints': result = service.deviceTrashFingerprints(); break
      case 'backupLibraryId': result = service.backupLibraryId(); break
      case 'createLibraryBackup': result = await service.createLibraryBackup(...request.args); break
      case 'restoreLibraryBackup': result = await service.restoreLibraryBackup(...request.args); break
      case 'workspace': result = service.workspace(); break
      case 'getPluginBookFields': result = service.getPluginBookFields(...request.args); break;
      case 'setPluginBookFields':
        result = service.setPluginBookFields(...request.args)
        if (Object.hasOwn(request.args[2], 'library-health')) health.invalidatePlugins()
        break
      case 'pluginBookInventory': result = service.pluginBookInventory(...request.args); break;
      case 'bookPage': result = service.bookPage(...request.args); break
      case 'bookFilterOptions': result = service.bookFilterOptions(...request.args); break
      case 'seriesOrder': result = service.seriesOrder(...request.args); break
      case 'saveSeriesOrder': result = service.saveSeriesOrder(...request.args); break
      case 'readingShelf': result = service.readingShelf(...request.args); break
      case 'setReadingStatus': result = service.setReadingStatus(...request.args); break
      case 'recordReadingOpen': result = service.recordReadingOpen(...request.args); break
      case 'trashPage': result = service.trashPage(...request.args); break
      case 'moveBooksToTrash': result = service.moveBooksToTrash(...request.args); break
      case 'restoreBooks': result = service.restoreBooks(...request.args); break
      case 'moveBookFormatsToTrash': result = service.moveBookFormatsToTrash(...request.args); break
      case 'restoreBookFormats': result = service.restoreBookFormats(...request.args); break
      case 'bookDetails': result = service.bookDetails(...request.args); break
      case 'editBook': result = service.editBook(...request.args); break
      case 'editBooks': result = service.editBooks(...request.args); break
      case 'createBook': result = service.createBook(...request.args); break
      case 'setOfficialThemes': result = await service.setOfficialThemes(...request.args); break
      case 'setTheme': result = service.setTheme(...request.args); break
      case 'themeResource': result = await service.themeResource(...request.args); break
      case 'setBookCover': result = await service.setBookCover(...request.args); break
      case 'applyDownloadedCover': result = service.applyDownloadedCover(...request.args); break
      case 'booklaneSyncInventory': result = service.booklaneSyncInventory(...request.args); break
      case 'booklaneSyncLocation': result = await service.booklaneSyncLocation(...request.args); break
      case 'matchBooklaneProgress': result = await service.matchBooklaneProgress(...request.args); break
      case 'readEpubAtPercentage': result = await service.readEpubAtPercentage(...request.args); break
      case 'readEpubChapter': result = await service.readEpubChapter(...request.args); break
      case 'epubExportSource': result = await service.epubExportSource(...request.args); break
      case 'preparePdfConversion': result = await service.preparePdfConversion(...request.args); break
      case 'attachConvertedPdf': result = await service.attachConvertedPdf(...request.args); break
      case 'cover': result = service.cover(...request.args); break
      case 'original': result = await service.original(...request.args); break
      case 'resolveImportDuplicate':
      case 'discardImportDuplicates':
      case 'importBooks':
      case 'importManagedBook':
      case 'importDeviceBook':
      case 'importBooklaneSyncEpub':
      case 'mergeBooks':
      case 'attachBookFile':
      case 'replaceBookFile':
      case 'importFolder': {
        const batch = imports.then(async () => {
          switch (request.method) {
            case 'resolveImportDuplicate': return service.resolveImportDuplicate(...request.args)
            case 'discardImportDuplicates': return service.discardImportDuplicates()
            case 'importBooks': return service.importBooks(...request.args)
            case 'importBooklaneSyncEpub': return service.importBooklaneSyncEpub(...request.args)
            case 'importManagedBook': return service.importManagedBook(...request.args)
            case 'importDeviceBook': return service.importDeviceBook(...request.args)
            case 'importFolder': return service.importFolder(...request.args)
            case 'mergeBooks': return service.mergeBooks(...request.args)
            case 'attachBookFile': return service.attachBookFile(...request.args)
            case 'replaceBookFile': return service.replaceBookFile(...request.args)
          }
        })
        imports = batch.then(() => {}, () => {})
        result = await batch
        break
      }
    }
    port.postMessage({ id: request.id, result })
  } catch (error) {
    port.postMessage({ id: request.id, error: (error as Error).message })
  }
})
void catalog.catch(() => {})
