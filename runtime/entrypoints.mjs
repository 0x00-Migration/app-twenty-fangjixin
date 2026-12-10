export function server(require) {
const exports = {};
"use strict";
Object.defineProperty(exports, "__esModule", {
    value: true
});
const _common = require("@nestjs/common");
const _core = require("@nestjs/core");
const _typeorm = require("@nestjs/typeorm");
const _bytes = /*#__PURE__*/ _interop_require_default(require("bytes"));
const _classvalidator = require("class-validator");
const _graphqltag = require("graphql-tag");
const _graphqlupload = require("graphql-upload");
const _loggerservice = require("./engine/core-modules/logger/logger.service");
const _twentyormglobalmanager = require("./engine/twenty-orm/twenty-orm-global.manager");
const _workspacecachestorageservice = require("./engine/workspace-cache-storage/workspace-cache-storage.service");
const _applycorstoexceptions = require("./utils/apply-cors-to-exceptions");
const _appmodule = require("./app.module");
require("./instrument");
const _settings = require("./engine/constants/settings");
function _interop_require_default(obj) {
    return obj && obj.__esModule ? obj : {
        default: obj
    };
}
const bootstrap = async ()=>{
    const app = await _core.NestFactory.create(_appmodule.AppModule, {
        cors: true,
        bufferLogs: process.env.LOGGER_IS_BUFFER_ENABLED === 'true',
        rawBody: true,
        snapshot: process.env.DEBUG_MODE === 'true'
    });
    const logger = app.get(_loggerservice.LoggerService);
    // TODO: Double check this as it's not working for now, it's going to be heplful for durable trees in twenty "orm"
    // // Apply context id strategy for durable trees
    // ContextIdFactory.apply(new AggregateByWorkspaceContextIdStrategy());
    // Apply class-validator container so that we can use injection in validators
    (0, _classvalidator.useContainer)(app.select(_appmodule.AppModule), {
        fallbackOnErrors: true
    });
    // Use our logger
    app.useLogger(logger);
    app.useGlobalFilters(new _applycorstoexceptions.ApplyCorsToExceptions());
    // Apply validation pipes globally
    app.useGlobalPipes(new _common.ValidationPipe({
        transform: true
    }));
    app.useBodyParser('json', {
        limit: _settings.settings.storage.maxFileSize
    });
    app.useBodyParser('urlencoded', {
        limit: _settings.settings.storage.maxFileSize,
        extended: true
    });
    // Graphql file upload
    app.use((0, _graphqlupload.graphqlUploadExpress)({
        maxFieldSize: (0, _bytes.default)(_settings.settings.storage.maxFileSize),
        maxFiles: 10
    }));
    let reportedFirstView = false;
    app.use('/healthz', (req, res, next)=>{
        if (req.method !== 'HEAD' || req.get('X-Twenty-First-View') !== 'painted') return next();
        if (!reportedFirstView) {
            reportedFirstView = true;
            process.send?.({
                type: 'foreground-ready'
            });
        }
        res.sendStatus(204);
    });
    await app.listen(process.env.TWENTY_HTTP_SOCKET ?? Number(process.env.PORT ?? 3000));
    process.send?.({
        type: 'ready'
    });
    const prepareWorkspace = async ()=>{
        const { warmWorkspace } = require('./workspace-warmup.cjs');
        if (await warmWorkspace(app.get((0, _typeorm.getDataSourceToken)('core')), app.get(_twentyormglobalmanager.TwentyORMGlobalManager), app.get(_workspacecachestorageservice.WorkspaceCacheStorageService), _graphqltag.gql)) {
            console.info('[twenty] Workspace data source and schema document ready');
        }
    };
    void prepareWorkspace().catch(()=>console.warn('[twenty] Workspace will initialize on demand'));
};
bootstrap();

}

export function worker(require) {
const exports = {};
"use strict";
Object.defineProperty(exports, "__esModule", {
    value: true
});
const _core = require("@nestjs/core");
const _exceptionhandlerservice = require("../engine/core-modules/exception-handler/exception-handler.service");
const _loggerservice = require("../engine/core-modules/logger/logger.service");
const _globalexceptionhandlerutil = require("../engine/utils/global-exception-handler.util");
const _queueworkermodule = require("./queue-worker.module");
require("../instrument");
async function bootstrap() {
    let exceptionHandlerService;
    let loggerService;
    try {
        const app = await _core.NestFactory.createApplicationContext(_queueworkermodule.QueueWorkerModule, {
            bufferLogs: process.env.LOGGER_IS_BUFFER_ENABLED === 'true'
        });
        loggerService = app.get(_loggerservice.LoggerService);
        exceptionHandlerService = app.get(_exceptionhandlerservice.ExceptionHandlerService);
        // Inject our logger
        app.useLogger(loggerService ?? false);
        process.send?.({
            type: 'ready'
        });
    } catch (err) {
        loggerService?.error(err?.message, err?.name);
        if (!(0, _globalexceptionhandlerutil.shouldFilterException)(err)) {
            exceptionHandlerService?.captureExceptions([
                err
            ]);
        }
        throw err;
    }
}
bootstrap();

}
