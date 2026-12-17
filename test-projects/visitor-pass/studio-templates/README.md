# Visitor Pass Studio integration (Increment 83)

The reusable `IndoorNavigationMap` is registered in the shared component catalog and in both Studio designer canvas and live preview. Its React Native implementation is in generator/app-template/components.

## Screen blueprints (not automatically inserted into a project)
- Security: login, visitor name, mobile, employee, purpose, photo capture (pending), gate dropdown, building dropdown, Gate In, navigation QR.
- Employee: login, visitor queue, Accept Meet In, End Meeting.
- Security checkout: search active visitor, Gate Out, generate feedback link.
- Visitor: public browser navigation and feedback (existing standalone functional-demo).

SQL scripts in ../sql and functional-demo/sql are required. No Studio project records or screen-to-API bindings are automatically created by this increment. Camera and SMS/WhatsApp delivery remain pending.

IndoorNavigationMap properties: mapUrl (HTTP/S image), markers [{x,y,label,type}], routePoints [{x,y}], originLabel, destinationLabel. x/y are 0..100 percentage positions. Route map is common; select the route data using gate/building in the application's data binding.
