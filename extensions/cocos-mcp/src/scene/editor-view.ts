export function viewState() {
  const facade = cce.SceneFacadeManager.getCurrentFacade();
  return {
    selectedNodes: facade.querySelection(),
    camera: facade.getCameraProperty(),
    verified: true,
  };
}
